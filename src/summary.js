import {pct} from './core.js';
export function isoDays(start,end){const days=[];let ms=Date.parse(`${start}T00:00:00Z`),stop=Date.parse(`${end}T00:00:00Z`);if(!Number.isFinite(ms)||!Number.isFinite(stop)||stop<ms||new Date(ms).toISOString().slice(0,10)!==start||new Date(stop).toISOString().slice(0,10)!==end)throw Error('Choose a valid start and end date');for(;ms<=stop;ms+=86400000)days.push(new Date(ms).toISOString().slice(0,10));return days;}
export const monthRange = month => {const [y,m]=month.split('-').map(Number);if(!y||m<1||m>12)throw Error('Invalid month');return [month+'-01',new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)];};
export function blocksForMonth(month,mode='weekly') {const [start,end]=monthRange(month);if(mode==='range')return [{label:`${start} — ${end}`,start,end}];return [0,1,2,3].map(i=>({label:`${i+1}`,start:`${month}-${String(i*7+1).padStart(2,'0')}`,end:i===3?end:`${month}-${String(i*7+7).padStart(2,'0')}`}));}
export function strengthAt(cls,date,strengths,entries){const saved=entries.find(e=>e.class_id===cls.id&&e.date===date);if(saved)return saved.strength_snapshot;return strengths.filter(s=>s.class_id===cls.id&&s.effective_from<=date).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0]?.strength??null;}
export function summarize(classes,assignments,profiles,entries,strengths,days,blocks,aggregation='average') {
 const groups=new Map();
 for(const cls of classes) {
  const owners=assignments.filter(a=>a.class_id===cls.id);
  const groupKey=owners.length?owners.map(o=>o.profile_id).sort().join('+'):`seed:${cls.seed_incharge_name||cls.id}`;
  if(!groups.has(groupKey))groups.set(groupKey,{key:groupKey,classes:[],name:owners.length?owners.map(o=>profiles.find(p=>p.id===o.profile_id)?.full_name||cls.seed_incharge_name).join('، '):cls.seed_incharge_name||'—'});
  groups.get(groupKey).classes.push(cls);
 }
 return [...groups.values()].map(group=>{
  const enrollment=group.classes.reduce((n,c)=>n+(strengthAt(c,days.at(-1),strengths,entries)||0),0);
  const computed=blocks.map(block=>{
   const series=days.filter(d=>d>=block.start&&d<=block.end).map(date=>{
    const records=group.classes.map(cls=>({entry:entries.find(e=>e.date===date&&e.class_id===cls.id),strength:strengthAt(cls,date,strengths,entries)}));
    // Do not treat a partially submitted combined row as a full group's attendance.
    if(records.some(r=>!r.entry||r.strength===null))return null;
    return {classCount:records.reduce((n,r)=>n+r.entry.present,0),assemblyCount:records.some(r=>r.entry.assembly_present===null)?null:records.reduce((n,r)=>n+r.entry.assembly_present,0),strength:records.reduce((n,r)=>n+r.strength,0)};
   }).filter(Boolean);
   const value=kind=>{const included=series.filter(s=>s[kind]!==null);if(!included.length)return {count:null,percent:null,days:0};const total=included.reduce((n,s)=>n+s[kind],0),denom=included.reduce((n,s)=>n+s.strength,0);return {count:Math.round((aggregation==='total'?total:total/included.length)*10)/10,percent:pct(total,denom),days:included.length};};
   return {block,...{class:value('classCount'),assembly:value('assemblyCount')}};
  });
  return {...group,enrollment,blocks:computed};
 });
}
export function discrepancies(entries,assignments,profiles,classes){
 const groups=new Map();
 for(const entry of entries.filter(e=>e.source==='teacher')){
  const owners=assignments.filter(a=>a.class_id===entry.class_id);
  for(const owner of owners){
   if(!groups.has(owner.profile_id))groups.set(owner.profile_id,{profile_id:owner.profile_id,name:profiles.find(p=>p.id===owner.profile_id)?.full_name||'—',checked:0,verified:0,corrected:0,gaps:[],corrections:[]});
   const group=groups.get(owner.profile_id);
   if(entry.verification==='verified'){group.checked++;group.verified++;}
   if(entry.verification==='corrected'&&entry.teacher_reported_present!==null){const gap=Math.abs(pct(entry.teacher_reported_present,entry.strength_snapshot)-pct(entry.present,entry.strength_snapshot));group.checked++;group.corrected++;group.gaps.push(gap);group.corrections.push({date:entry.date,cls:classes.find(c=>c.id===entry.class_id)?.label_ur||entry.class_id,reported:entry.teacher_reported_present,counted:entry.present,gap,note:entry.verification_note});}
  }
 }
 return [...groups.values()].map(g=>({...g,averageGap:g.gaps.length?Math.round(g.gaps.reduce((a,b)=>a+b,0)/g.gaps.length*10)/10:0,corrections:g.corrections.sort((a,b)=>b.gap-a.gap)})).sort((a,b)=>b.averageGap-a.averageGap);
}
