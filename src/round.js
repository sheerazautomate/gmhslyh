// Principal's round (observe and save) and teacher ranking.
import {safe} from './core.js';
import {lang} from './i18n.js';
import {scoreDate} from './points.js';
import {teacherAttendanceScore} from './paper-points.js';
import {functionResult} from './function-result.js';

const OFFICE=['leave','monthly_donation','enrollment','result_file','social_media','assembly_photo','extra_duty'];
const L=(en,ur)=>lang==='ur'?ur:en;
const ui={cls:null,teacher:null,draft:{},period:'daily',rank:null,msg:''};
let ctx;
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}};
const boxKey=()=>`round:${ctx.state.profile.id}:outbox`;
const outbox=()=>read(boxKey(),{});
function rules(){const s=ctx.state,k=`round:${s.profile.id}:rules`;if(s.scoringRules.length)write(k,s.scoringRules);else s.scoringRules=read(k,[]);
 return s.scoringRules.filter(r=>r.active&&r.frequency&&r.entry_mode!=='automatic'&&r.criterion_key!=='extra_duty');}
const teachers=()=>ctx.state.profiles.filter(p=>p.role==='teacher');
const inClass=id=>ctx.state.assignments.filter(a=>a.class_id===id).map(a=>teachers().find(t=>t.id===a.profile_id)).filter(Boolean);
function saved(tid,r){const date=scoreDate(r.frequency,ctx.state.date);
 return outbox()[`${tid}|${date}|${r.criterion_key}`]||ctx.state.points.find(p=>p.profile_id===tid&&p.date===date&&p.criterion_key===r.criterion_key&&(p.event_key||'main')==='main');}
const visited=tid=>ctx.state.points.some(p=>p.profile_id===tid&&p.date===ctx.state.date&&p.status==='approved'&&p.source!=='teacher')||Object.values(outbox()).some(x=>x.profile_id===tid&&x.date===ctx.state.date);

function options(r){
 const n=(a,b)=>Array.from({length:b-a+1},(_,i)=>[a+i,String(a+i)]);
 if(r.input_type==='yes_no')return [[1,'✓'],[0,'✗']];
 if(r.formula_type==='scout')return n(0,Number(r.formula_config.required_students));
 if(r.formula_type==='leave')return [[0,'0'],[1,'1'],[2,'2+']];
 if(r.input_type==='choice'&&r.max_points)return n(0,Number(r.max_points));
 if(r.input_type==='percent'&&r.tiers?.length){const t=r.tiers.map(x=>Number(x.min)).sort((a,b)=>a-b);return [[0,`<${t[0]}%`],...t.map(v=>[v,`${v}%+`])];}
 return null;
}
function field(tid,r){
 const k=r.criterion_key,old=saved(tid,r),self=old?.status==='pending';
 const val=ui.draft[k]??(old&&!self?old.raw_value:''),opts=options(r);
 return `<div class="ind"><b>${safe(lang==='ur'?r.label_ur:r.label_en)}</b>${self?`<small class="warn">${L('Teacher says','استاد کے مطابق')}: ${safe(old.raw_value)}</small>`:''}
 ${opts?`<div class="opts">${opts.map(([v,label])=>`<button type="button" data-r="pick" data-k="${k}" data-v="${v}" aria-pressed="${String(val)===String(v)}">${safe(label)}</button>`).join('')}</div>`
 :`<input type="number" min="0" inputmode="numeric" data-rn="${k}" value="${safe(val)}">`}</div>`;
}
function visit(){
 const s=ctx.state,row=s.rows.find(x=>x.id===ui.cls),list=ui.cls?inClass(ui.cls):[];
 const t=teachers().find(x=>x.id===ui.teacher),all=rules();
 const round=all.filter(r=>!OFFICE.includes(r.criterion_key)),office=all.filter(r=>OFFICE.includes(r.criterion_key));
 return `<div class="actions"><button type="button" data-r="back">${L('Back to classes','واپس')}</button></div>
 ${row?`<h2>${safe(lang==='ur'?row.label_ur:row.label_en)}</h2>${ctx.entryCard(row)}`:''}
 ${list.length>1?`<div class="opts">${list.map(x=>`<button type="button" data-r="teacher" data-id="${x.id}" aria-pressed="${x.id===ui.teacher}">${safe(x.full_name)}</button>`).join('')}</div>`:''}
 ${t?`<section class="card"><h3>${safe(t.full_name)}</h3>${round.map(r=>field(t.id,r)).join('')}
 <details><summary>${L('Office record items','دفتری ریکارڈ')}</summary>${office.map(r=>field(t.id,r)).join('')}</details>
 <label>${L('Remark','ریمارکس')}<input id="roundNote"></label>
 <button type="button" class="big" data-r="save">${L('Save and next','محفوظ کر کے اگلا')}</button></section>`
 :''}${ui.cls&&!list.length?`<p class="warn">${L('This class has no incharge. Choose the teacher to score.','اس کلاس کا انچارج مقرر نہیں۔ استاد منتخب کریں۔')}</p><div class="opts">${teachers().map(x=>`<button type="button" data-r="teacher" data-id="${x.id}" aria-pressed="${x.id===ui.teacher}">${safe(x.full_name)}</button>`).join('')}</div>
 ${teachers().length?'':`<form id="quickTeacher" class="card"><label>${L('Add teacher by name','نام سے استاد شامل کریں')}<input name="full_name" required></label><button>${L('Add teacher','شامل کریں')}</button></form>`}`:''}`;
}
export function roundView(context){
 ctx=context;const s=ctx.state,waiting=Object.keys(outbox()).length;
 const head=`${waiting?`<p class="warn">${waiting} ${L('scores waiting to upload','اندراجات اپلوڈ ہونا باقی')} <button type="button" data-r="sync">${L('Upload now','اپلوڈ کریں')}</button></p>`:''}${ui.msg?`<p class="warn">${safe(ui.msg)}</p>`:''}`;
 if(ui.cls||ui.teacher)return head+visit();
 const assigned=new Set(s.assignments.map(a=>a.profile_id));
 const item=(attr,title,sub,done)=>`<button type="button" class="stop" ${attr}><b>${safe(title)}</b><span>${safe(sub)}</span><i>${done?'✓':''}</i></button>`;
 const missing=unlinked().length;
 return `${head}<h2>${L('Round','راؤنڈ')}</h2>${ctx.dateBar()}
 ${missing?`<button type="button" class="big" data-r="import">${L(`Set up incharges from your class list (${missing} classes)`,`کلاس فہرست سے انچارج مقرر کریں (${missing})`)}</button>`:''}
 ${s.rows.map(c=>{const list=inClass(c.id);return item(`data-r="class" data-id="${c.id}"`,lang==='ur'?c.label_ur:c.label_en,list.map(x=>x.full_name).join('، ')||'—',list.length&&list.every(x=>visited(x.id)));}).join('')}
 <details><summary>${L('Teachers without a class','بغیر کلاس اساتذہ')}</summary>${teachers().filter(x=>!assigned.has(x.id)).map(x=>item(`data-r="person" data-id="${x.id}"`,x.full_name,x.designation||'',visited(x.id))).join('')}
 <form id="quickTeacher" class="card"><label>${L('Add teacher by name','نام سے استاد شامل کریں')}<input name="full_name" required></label><button>${L('Add teacher','شامل کریں')}</button></form></details>`;
}
export function rankingView(context){
 ctx=context;
 const tabs=[['daily',L('Today','آج')],['weekly',L('Week','ہفتہ')],['monthly',L('Month','مہینہ')]];
 return `<h2>${L('Ranking','درجہ بندی')}</h2>${ctx.dateBar()}<div class="opts">${tabs.map(([k,v])=>`<button type="button" data-r="period" data-k="${k}" aria-pressed="${ui.period===k}">${v}</button>`).join('')}</div>
 ${!ui.rank?`<p>${L('Loading…','لوڈ ہو رہا ہے…')}</p>`:ui.rank.length?ui.rank.map((x,i)=>`<details class="card"><summary>${i+1}. ${safe(x.name)} <b>${x.pct}%</b> <small>${x.got}/${x.max}, ${x.days} ${L('days checked','دن')}</small></summary>${x.parts.map(p=>`<div class="space"><span>${safe(p.label)}</span><span>${p.got}/${p.max}</span></div>`).join('')}</details>`).join(''):`<p>${L('Nothing checked in this period. Start a round.','اس مدت میں کوئی اندراج نہیں۔')}</p>`}`;
}
export async function loadRanking(context){
 ctx=context;const {db,state:s}=ctx;ui.rank=null;
 const from=ui.period==='daily'?s.date:scoreDate(ui.period,s.date);
 const get=async(table)=>{const all=[];for(let i=0;;i+=1000){const {data,error}=await db.from(table).select('*').gte('date',from).lte('date',s.date).order('date').range(i,i+999);if(error)throw error;all.push(...data);if(data.length<1000)return all;}};
 const [points,entries]=await Promise.all([get('teacher_points'),get('daily_attendance')]);
 const auto=s.scoringRules.find(r=>r.active&&r.criterion_key==='attendance'&&r.entry_mode==='automatic');
 const dates=[...new Set(entries.map(e=>e.date))];
 ui.rank=teachers().map(t=>{
  const records=points.filter(p=>p.profile_id===t.id&&p.status==='approved');
  if(auto)for(const d of dates){const a=teacherAttendanceScore(t.id,d,s.assignments,entries,auto,s.settings.points_aggregation||'average');if(a)records.push(a);}
  const parts={},days=new Set();let got=0,max=0;
  for(const p of records){const r=s.scoringRules.find(x=>x.criterion_key===p.criterion_key);if(!r?.max_points)continue;
   const part=parts[p.criterion_key]||={label:lang==='ur'?r.label_ur:r.label_en,got:0,max:0};
   part.got+=Number(p.points);part.max+=Number(r.max_points);got+=Number(p.points);max+=Number(r.max_points);days.add(p.date);}
  return max?{name:t.full_name,got,max,days:days.size,pct:Math.round(100*got/max),parts:Object.values(parts)}:null;
 }).filter(Boolean).sort((a,b)=>b.pct-a.pct||b.max-a.max);
}
export async function syncRound(context){
 ctx=context;if(!navigator.onLine)return;ui.msg='';
 for(const [key,x] of Object.entries(outbox())){
  const {error}=await ctx.db.rpc('submit_points',{target_profile:x.profile_id,target_date:x.date,criterion:x.criterion_key,score:x.raw_value,details:x.note});
  if(error){ui.msg=error.message;continue;}
  const box=outbox();if(JSON.stringify(box[key])===JSON.stringify(x)){delete box[key];write(boxKey(),box);}
 }
}
const unlinked=()=>(ctx.state.classes||[]).filter(c=>c.active!==false&&c.seed_incharge_name?.trim()&&!ctx.state.assignments.some(a=>a.class_id===c.id));
const newAccount=async(full_name)=>{const id=crypto.randomUUID().replace(/-/g,'');
 await functionResult(await ctx.db.functions.invoke('manage-user',{body:{action:'create',role:'teacher',full_name,username:`t_${id.slice(0,12)}`,password:crypto.randomUUID()}}));return `t_${id.slice(0,12)}`;};
// Turns the names already stored on each class into teacher records and assigns them. Safe to run again.
async function importIncharges(){
 const {db}=ctx,same=n=>n.trim().replace(/\s+/g,' ').toLowerCase();
 const list=async()=>{const {data,error}=await db.from('profiles').select('id,full_name,username').eq('role','teacher');if(error)throw error;return data;};
 let known=await list();
 for(const c of unlinked()){
  const name=c.seed_incharge_name.trim();let t=known.find(x=>same(x.full_name)===same(name));
  if(!t){const username=await newAccount(name);known=await list();t=known.find(x=>x.username===username);}
  if(!t)throw Error(`Could not create ${name}`);
  const {error}=await db.from('class_incharges').upsert({class_id:c.id,profile_id:t.id},{onConflict:'class_id,profile_id',ignoreDuplicates:true});if(error)throw error;
 }
}
function open(cls,teacher){ui.cls=cls;ui.teacher=teacher??inClass(cls)[0]?.id??null;ui.draft={};ui.msg='';scrollTo(0,0);}
export function initRound(context){
 ctx=context;const {state:s,render}=ctx;
 document.addEventListener('input',e=>{if(e.target.dataset.rn)ui.draft[e.target.dataset.rn]=e.target.value;});
 document.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-r]');if(!b)return;const {r,id,k,v}=b.dataset;
  try{
   if(r==='pick'){ui.draft[k]=v;b.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));return;}
   if(r==='import'){b.disabled=true;b.textContent=L('Setting up, please wait…','انتظار کریں…');try{await importIncharges();}finally{await ctx.reload(true);}}
   if(r==='class')open(Number(id));
   if(r==='person')open(null,id);
   if(r==='teacher'){ui.teacher=id;ui.draft={};}
   if(r==='back'){ui.cls=ui.teacher=null;}
   if(r==='period'){ui.period=k;ui.rank=null;render();await loadRanking(ctx);}
   if(r==='sync'){await syncRound(ctx);await ctx.reload();}
   if(r==='save'){
    const box=outbox(),note=document.querySelector('#roundNote').value.trim()||null;
    for(const rule of rules()){const raw=ui.draft[rule.criterion_key];if(raw===undefined||raw==='')continue;
     const date=scoreDate(rule.frequency,s.date);
     box[`${ui.teacher}|${date}|${rule.criterion_key}`]={profile_id:ui.teacher,date,criterion_key:rule.criterion_key,raw_value:Number(raw),note};}
    if(!Object.keys(ui.draft).length){ui.msg=L('Tap at least one item first. A remark is saved with scored items.','پہلے کوئی ایک اندراج کریں۔');render();return;}
    if(!write(boxKey(),box))throw Error('Phone storage is full; nothing was saved');
    const list=ui.cls?inClass(ui.cls):[],next=list[list.findIndex(x=>x.id===ui.teacher)+1];
    const room=s.rows[s.rows.findIndex(x=>x.id===ui.cls)+1];
    if(next){ui.teacher=next.id;ui.draft={};}else if(ui.cls&&room)open(room.id);else ui.cls=ui.teacher=null;
    render();await syncRound(ctx);await ctx.reload();
   }
   render();
  }catch(error){ui.msg=error.message;render();}
 });
 document.addEventListener('submit',async e=>{
  if(e.target.id!=='quickTeacher')return;e.preventDefault();
  try{
   await newAccount(new FormData(e.target).get('full_name'));
   await ctx.reload(true);
  }catch(error){ui.msg=error.message;}
  render();
 });
 addEventListener('online',async()=>{if(s.profile?.role==='principal'){await syncRound(ctx);await ctx.reload();render();}});
}
