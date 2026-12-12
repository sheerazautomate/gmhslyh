const DB = 'school-attendance-queue';
function open() {return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('entries',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function transaction(mode, cb) {const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('entries',mode);const store=tx.objectStore('entries');let result;try{const req=cb(store);req.onsuccess=()=>{result=req.result;};}catch(e){tx.abort();reject(e);}tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=()=>{db.close();reject(tx.error);};tx.onabort=()=>{db.close();reject(tx.error||new Error('Offline database transaction aborted'));};});}
export const queueEntry = item => transaction('readwrite',s=>s.put({...item,key:`${item.actor_id}:${item.class_id}:${item.date}`}));
export const queued = () => transaction('readonly',s=>s.getAll());
export const removeEntry = key => transaction('readwrite',s=>s.delete(key));
// Keep failed entries for manual retry; never discard on network/auth/validation failure.
const inFlight = new Map();
export function syncQueue(supabase, actorId) {
 if(inFlight.has(actorId))return inFlight.get(actorId);
 const task=(async()=>{
  const errors=[];
  for(const item of (await queued()).filter(x=>x.actor_id===actorId)) {
   const {key,actor_id,...payload}=item;
   const {error}=await supabase.rpc('save_attendance',{payload});
   if(error) errors.push(`${key}: ${error.message}`);
   else {
    const current=await transaction('readonly',s=>s.get(key));
    // A newer offline edit may replace this key while the request is in flight.
    if(JSON.stringify(current)===JSON.stringify(item))await removeEntry(key);
   }
  }
  return errors;
 })().finally(()=>{inFlight.delete(actorId);});
 inFlight.set(actorId,task);
 return task;
}
