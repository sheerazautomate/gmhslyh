import {createClient} from '@supabase/supabase-js';
import {functionResult} from './function-result.js';
import {karachiDate,displayDate,pct,totals,safe,loginEmail,isPrincipal} from './core.js';
import {lang,t,setLanguage} from './i18n.js';
import {queueEntry,queued,syncQueue} from './offline.js';
import {printRegister,downloadExcel,downloadBackup} from './print.js';
import {isoDays,monthRange,blocksForMonth,summarize,discrepancies} from './summary.js';
import {printDocument,summaryTable,exportSummary,discrepancyTable,exportDiscrepancies} from './report-export.js';
import {scoreDate,scoreForPeriod,approvedTotal} from './points.js';
import {calculateScore} from './scoring.js';
import {workingDates,buildPaperSheet,teacherAttendanceScore} from './paper-points.js';
import {buildFullData,printFullReport,exportFullReport} from './full-report.js';
import {roundView,rankingView,loadRanking,syncRound,initRound} from './round.js';
import './style.css';

const app=document.querySelector('#app');
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const db=url&&key?createClient(url,key):null;
const state={profile:null,view:'home',date:karachiDate(),rows:[],classes:[],profiles:[],assignments:[],settings:{},finalization:null,pending:0,error:'',busy:false,ready:false,noticeEntries:[],month:karachiDate().slice(0,7),report:null,schoolDay:null,fullReport:null,fullRange:null,dashboard:null,scoringRules:[],points:[],pointDate:karachiDate(),pointMonth:karachiDate().slice(0,7),sheetTeacher:null,sheet:null,sheetRanks:[],sheetPoints:[],sheetEntries:[],sheetRemarks:[],sheetDays:[],pointVisits:[],pointClassVisits:[],attendanceTeacherVisit:false,rosterClass:null,roster:[],evidence:[],visits:[]};
const setting = k => state.settings[k];
const cacheKey = (suffix) => `school:${state.profile?.id}:${suffix}`;
function saveCache(suffix,value){try{localStorage.setItem(cacheKey(suffix),JSON.stringify(value));}catch{}}
function readCache(suffix){try{return JSON.parse(localStorage.getItem(cacheKey(suffix))||'null');}catch{return null;}}
function notice(message,type='error'){state.error=message;render();setTimeout(()=>{if(state.error===message){state.error='';render();}},7000);}
function err(e){notice(e?.message||String(e));}
function check(result){if(result.error) throw result.error;return result.data;}
function inputDate(id,value=state.date){return `<input type="date" id="${id}" value="${safe(value)}">`;}
function nameFor(c){const ass=state.assignments.filter(a=>a.class_id===c.id).map(a=>state.profiles.find(p=>p.id===a.profile_id)?.full_name).filter(Boolean);return ass.join('، ')||c.seed_incharge_name||'—';}
async function updatePending(){state.pending=(await queued()).filter(x=>x.actor_id===state.profile?.id).length;const el=document.querySelector('#status');if(el) el.innerHTML=statusText();}
function statusText(){return `${navigator.onLine?'● '+t('synced'):'● '+t('offline')} ${state.pending?` · ${state.pending} ${t('pending')}`:''}`;}
async function load() {
 if(!db)return render();
 const {data:{session}}=await db.auth.getSession();
 if(!session){state.profile=null;state.ready=true;return render();}
 try {
  try{state.profile=check(await db.from('profiles').select('*').eq('id',session.user.id).single());saveCache('profile',state.profile);}
  catch(e){if(navigator.onLine)throw e;state.profile=JSON.parse(localStorage.getItem(`school:${session.user.id}:profile`)||'null');if(!state.profile)throw e;}
  if(!state.profile.active)throw Error('Account disabled');
  try{await refresh();}catch(e){if(navigator.onLine)throw e;const cached=readCache('base');if(!cached)throw e;Object.assign(state,cached);const rows=readCache(`rows:${state.date}`);if(rows)state.rows=rows;else await loadRows();await updatePending();state.error='Offline: showing last saved data. Pending entries will sync when online.';}
  state.ready=true;render();
  if(navigator.onLine){await flush();if(isPrincipal(state.profile)){await syncRound(roundContext);await loadPoints();render();}}
 }catch(e){state.ready=true;err(e);}
}
async function refresh(){
 const principal=isPrincipal(state.profile);
 const [classes,assignments,settings,profiles]=await Promise.all([
  db.from('classes').select('*').eq('active',true).order('sort_order'),
  db.from('class_incharges').select('class_id,profile_id'),
  db.from('settings').select('key,value'),
  principal?db.from('profiles').select('id,full_name,designation,phone,username,role').order('full_name'):Promise.resolve({data:[],error:null})
 ]);
 state.classes=check(classes);state.assignments=check(assignments);state.settings=Object.fromEntries(check(settings).map(s=>[s.key,s.value]));state.profiles=check(profiles);
 await loadRows();
 await loadPoints();
 if(principal)await loadDashboard();
 if(!principal){const cutoff=karachiDate(new Date(Date.now()-30*86400000));state.noticeEntries=check(await db.from('daily_attendance').select('class_id,date,present,teacher_reported_present,source,verification').gte('date',cutoff).or('locked_by_principal.eq.true,verification.eq.corrected').order('date',{ascending:false}).limit(20));}
 saveCache('base',{classes:state.classes,assignments:state.assignments,settings:state.settings,profiles:state.profiles,noticeEntries:state.noticeEntries});await updatePending();
}
async function loadRows(){
 if(!state.profile)return;
 if(!navigator.onLine){const saved=readCache(`rows:${state.date}`);if(saved){state.rows=saved;state.visits=readCache(`visits:${state.date}`)||[];return;}}
 const principal=isPrincipal(state.profile);
 const myIds=state.assignments.filter(a=>a.profile_id===state.profile.id).map(a=>a.class_id);
 const cs=state.classes.filter(c=>principal||myIds.includes(c.id));
 const [strengths,entries,final,schoolDay,visits,teacherVisit]=await Promise.all([
  db.from('class_strength').select('*').lte('effective_from',state.date),
  db.from('daily_attendance').select('*').eq('date',state.date),
  principal?db.from('day_finalization').select('*').eq('date',state.date).maybeSingle():Promise.resolve({data:null,error:null}),
  db.from('school_days').select('*').eq('date',state.date).maybeSingle(),
  db.from('class_visits').select('*').eq('date',state.date),
  principal?Promise.resolve({data:[],error:null}):db.from('teacher_visit_locks').select('locked').eq('date',state.date).eq('profile_id',state.profile.id)
 ]);
 const ss=check(strengths),es=check(entries);state.finalization=check(final);state.schoolDay=check(schoolDay);state.visits=check(visits);state.attendanceTeacherVisit=check(teacherVisit).some(v=>v.locked);
 state.rows=cs.map(c=>{
  const entry=es.find(e=>e.class_id===c.id)||null;
  const historical=ss.filter(s=>s.class_id===c.id).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0];
  return {...c,strength:entry?.strength_snapshot??historical?.strength??null,entry,incharge_name:nameFor(c)};
 });
 saveCache(`rows:${state.date}`,state.rows);saveCache(`visits:${state.date}`,state.visits);
}
async function loadPoints(){
 const [rules,points,visits,classVisits]=await Promise.all([
  db.from('scoring_rules').select('*').order('sort_order',{ascending:true,nullsFirst:false}).order('criterion_key'),
  db.from('teacher_points').select('*').gte('date',scoreDate('weekly',scoreDate('monthly',state.pointDate))).lte('date',state.pointDate).order('id'),
  db.from('teacher_visit_locks').select('*').eq('date',state.pointDate),
  db.from('class_visits').select('class_id,date,locked').eq('date',state.pointDate)
 ]);
 state.scoringRules=check(rules);state.points=check(points);state.pointVisits=check(visits);state.pointClassVisits=check(classVisits);
}
async function loadPaperSheet(){
 const [start,end]=monthRange(state.pointMonth),today=karachiDate();
 const from=scoreDate('weekly',start),last=end>today?today:end;
 const [points,entries,schoolDays,remarks]=await Promise.all([
  fetchRange('teacher_points','date',from,end,'id'),
  fetchRange('daily_attendance','date',start,end),
  db.from('school_days').select('*').gte('date',start).lte('date',end),
  db.from('teacher_point_remarks').select('*').gte('date',start).lte('date',end)
 ]);
 state.sheetPoints=points;state.sheetEntries=entries;state.sheetRemarks=check(remarks);
 state.sheetRanks=isPrincipal(state.profile)||setting('show_teacher_rank')?check(await db.rpc('points_leaderboard',{target_month:start})):[];
 state.sheetDays=last<start?[]:workingDates(state.pointMonth,check(schoolDays),setting('weekend_days')||[0],today);
 const teachers=isPrincipal(state.profile)?state.profiles.filter(p=>p.role==='teacher'):[state.profile];
 if(!teachers.some(p=>p.id===state.sheetTeacher))state.sheetTeacher=teachers[0]?.id||null;
 state.sheet=state.sheetTeacher?buildPaperSheet({teacher:state.sheetTeacher,month:state.pointMonth,days:state.sheetDays,rules:state.scoringRules,points,assignments:state.assignments,entries,aggregation:setting('points_multiclass_aggregation')||'average',monthlyCap:setting('points_monthly_cap'),remarks:state.sheetRemarks.filter(r=>r.profile_id===state.sheetTeacher)}):null;
}
function paperSheetTable(sheet,interactive=false){
 return `<div class="tablewrap"><table class="paperSheet"><thead><tr><th>${t('date')}</th>${sheet.rules.map(r=>`<th title="${safe(lang==='ur'?r.label_ur:r.label_en)}">${safe(lang==='ur'?r.label_ur:r.label_en)}</th>`).join('')}<th>${t('note')}</th><th>${t('total')}</th></tr></thead><tbody>${sheet.rows.map(row=>`<tr><th>${displayDate(row.date)}</th>${row.cells.map((cell,i)=>`<td>${interactive?`<button class="secondary sheetCell" data-pointcell="${safe(sheet.rules[i].criterion_key)}" data-day="${row.date}" ${!sheet.rules[i].active||sheet.rules[i].entry_mode==='automatic'?'disabled':''}>${cell?`${cell.points}${cell.pending?' …':''}`:'—'}</button>`:cell?`${cell.points}${cell.pending?' …':''}`:'—'}</td>`).join('')}<td>${interactive||!isPrincipal(state.profile)&&row.date===karachiDate()&&!state.pointVisits.some(v=>v.profile_id===state.profile.id&&v.locked)&&!state.pointClassVisits.some(v=>v.locked&&state.assignments.some(a=>a.profile_id===state.profile.id&&a.class_id===v.class_id))?`<button class="secondary sheetCell" data-pointremark="${row.date}">${safe(row.remark||'—')}</button>`:safe(row.remark||'')}</td><th>${row.running}</th></tr>`).join('')}<tr><th>${t('total')}</th>${sheet.rules.map((_,i)=>`<th>${sheet.rows.reduce((n,r)=>n+(r.cells[i]?.points||0),0)}</th>`).join('')}<td></td><th>${sheet.total}${sheet.uncappedTotal!==sheet.total?` (${sheet.uncappedTotal} ${t('beforeCap')})`:''}</th></tr></tbody></table></div>`;
}
function paperSheetView(){const principal=isPrincipal(state.profile),teachers=principal?state.profiles.filter(p=>p.role==='teacher'):[state.profile],sheet=state.sheet;
 const ranks=state.sheetRanks;
 return `<section class="card"><h2>${t('monthlySheet')}</h2><label>${t('month')}<input id="pointMonthPicker" type="month" value="${safe(state.pointMonth)}"></label>${principal?`<label>${t('name')}<select id="sheetTeacher">${teachers.map(p=>`<option value="${p.id}" ${p.id===state.sheetTeacher?'selected':''}>${safe(p.full_name)}</option>`).join('')}</select></label>`:''}${sheet?`<p>${t('name')}: ${safe(teachers.find(p=>p.id===state.sheetTeacher)?.full_name||'')} · ${t('total')}: ${sheet.total}</p>${paperSheetTable(sheet,principal)}${principal?`<div class="actions"><button data-action="sheetPrint">${t('print')}</button><button data-action="sheetExcel">${t('excel')}</button></div>`:''}`:`<p>${t('empty')}</p>`}${principal||setting('show_teacher_rank')?`<h3>${t('rank')}</h3><ol>${ranks.map(p=>`<li>${safe(p.full_name)} — ${p.total} (${p.rank_position})</li>`).join('')}</ol>`:''}</section>`;
}
const frequencies=['daily','weekly','monthly','per_duty','per_update'];
const entryModes=['teacher_submit','principal_enter','automatic'];
const formulas=['manual','scout','leave','per_student','tiers'];
function ruleForm(rule){
 const existing=!!rule,selected=(options,value,allowBlank=false)=>`${allowBlank?`<option value="">${t('chooseFrequency')}</option>`:''}${options.map(x=>`<option value="${x}" ${value===x?'selected':''}>${x}</option>`).join('')}`;
 return `<form class="card ${existing?'ruleForm':''}" ${existing?`data-key="${safe(rule.criterion_key)}"`:'id="criterionForm"'}>
 ${existing?`<h3>${safe(rule.criterion_key)}</h3>`:`<label>Key<input name="criterion_key" pattern="[a-z0-9_]+" required></label>`}
 <label>اردو<input name="label_ur" value="${safe(rule?.label_ur||'')}" required></label>
 <label>${t('paperOrder')}<input type="number" name="sort_order" min="1" step="1" value="${safe(rule?.sort_order??'')}"></label>
 <label>English<input name="label_en" value="${safe(rule?.label_en||'')}" required></label>
 <label>${t('frequency')}<select name="frequency">${selected(frequencies,rule?.frequency,true)}</select></label>
 <label>${t('entryMode')}<select name="entry_mode">${selected(entryModes,rule?.entry_mode||'teacher_submit')}</select></label>
 <label>${t('inputType')}<select name="input_type">${selected(['number','percent','amount','count','choice','yes_no'],rule?.input_type||'number')}</select></label>
 <label>${t('formula')}<select name="formula_type">${selected(formulas,rule?.formula_type||'manual')}</select></label>
 <label>${t('maximum')} (${t('emptyUncapped')})<input type="number" name="max_points" min="0.01" step="0.01" value="${safe(rule?.max_points??'')}"></label>
 <label>${t('parameters')} (JSON)<textarea name="formula_config" rows="3">${safe(JSON.stringify(rule?.formula_config||{}))}</textarea></label>
 <label>${t('tiers')} (JSON: [{"min":0,"points":0}])<textarea name="tiers" rows="3">${safe(JSON.stringify(rule?.tiers||[]))}</textarea></label>
 <label>${t('status')}<select name="active"><option value="false" ${!rule?.active?'selected':''}>${t('disabled')}</option><option value="true" ${rule?.active?'selected':''}>${t('enabled')}</option></select></label>
 <button>${t('save')}</button></form>`;
}
function rubricEditor(){return `<section class="card"><h3>${t('criteria')}</h3><p class="warn">${t('rubricWarning')}</p>${state.scoringRules.map(ruleForm).join('')}<details><summary>${t('addCriterion')}</summary>${ruleForm(null)}</details></section>`;}
function rulePayload(form){const x=Object.fromEntries(new FormData(form));
 x.sort_order=x.sort_order.trim()?Number(x.sort_order):null;
 if(x.sort_order!==null&&(!Number.isInteger(x.sort_order)||x.sort_order<1))throw Error('Paper column order must be a positive integer');
 x.max_points=x.max_points.trim()?Number(x.max_points):null;
 if(x.max_points!==null&&(!Number.isFinite(x.max_points)||x.max_points<=0))throw Error('Maximum must be positive');
 try{x.formula_config=JSON.parse(x.formula_config);x.tiers=JSON.parse(x.tiers);}catch{throw Error('Invalid JSON formula parameters or tiers');}
 if(!x.formula_config||Array.isArray(x.formula_config)||typeof x.formula_config!=='object'||!Array.isArray(x.tiers))throw Error('Parameters must be an object and tiers an array');
 if(x.max_points===null&&x.formula_type!=='per_student'&&!(x.formula_type==='tiers'&&x.formula_config.multiply_by_input===true)&&x.active==='true')throw Error('Only per-student rules can be uncapped');
 if(x.formula_type==='scout'&&(!Number.isInteger(Number(x.formula_config.required_students))||Number(x.formula_config.required_students)<0||!Number.isFinite(Number(x.formula_config.points_per_student))))throw Error('Set required_students and points_per_student');
 if(x.formula_type==='leave'&&(!Number.isFinite(Number(x.formula_config.starting_points))||!Number.isFinite(Number(x.formula_config.deduction_per_leave))))throw Error('Set starting_points and deduction_per_leave');
 if(x.formula_type==='per_student'&&(!Number.isFinite(Number(x.formula_config.points_per_student))||Number(x.formula_config.points_per_student)<0))throw Error('Set points_per_student');
 if(x.formula_type==='tiers'&&x.active==='true'&&!x.tiers.length)throw Error('Tier table required');
 if(x.tiers.some(t=>!Number.isFinite(Number(t.min))||Number(t.min)<0||!Number.isFinite(Number(t.points))||Number(t.points)<0||(x.max_points!==null&&Number(t.points)>x.max_points)))throw Error('Each tier needs a non-negative minimum and points within the maximum');
 if(x.frequency==='per_update'&&x.active==='true'&&(x.formula_type!=='tiers'||x.input_type!=='percent'||x.max_points===null))throw Error('Per-update rules need percent input, tiers and a maximum');
 if(x.frequency==='per_duty'&&x.active==='true'&&(x.formula_type!=='manual'||x.input_type!=='yes_no'||x.max_points<1))throw Error('Per-duty rules need manual yes/no input and maximum at least 1');
 if(!x.frequency&&x.active==='true')throw Error('Choose a frequency before enabling a rule');
 x.frequency=x.frequency||null;x.active=x.active==='true';x.entered_by=x.entry_mode==='automatic'?'auto':'teacher';return x;
}
function scoringView(){
 const principal=isPrincipal(state.profile);
 const teachers=principal?state.profiles.filter(p=>p.role==='teacher'):[state.profile];
 const active=state.scoringRules.filter(r=>r.active&&r.entry_mode!=='automatic');
 const finalized=state.pointDate===state.date&&!!state.finalization?.finalized_at;
 const visitLockedFor=p=>state.pointVisits.some(v=>v.profile_id===p.id&&v.locked)||state.pointClassVisits.some(v=>v.locked&&state.assignments.some(a=>a.profile_id===p.id&&a.class_id===v.class_id));
 return `${paperSheetView()}<h2>${t('points')}</h2><p>${t('submissionNote')}</p><label>${t('date')}${inputDate('pointDate',state.pointDate)}</label>${finalized?`<p class="warn">${t('reopen')} ${t('date')} ${t('points')}</p>`:''}
 ${principal?`<section class="card"><h3>${t('approvalInbox')} (${state.sheetPoints.filter(x=>x.status==='pending'&&x.date.slice(0,7)===state.pointMonth).length})</h3>${state.sheetPoints.filter(x=>x.status==='pending'&&x.date.slice(0,7)===state.pointMonth).map(x=>`<div class="space"><span>${safe(state.profiles.find(p=>p.id===x.profile_id)?.full_name||'')} · ${safe(state.scoringRules.find(r=>r.criterion_key===x.criterion_key)?.label_en||x.criterion_key)} · ${displayDate(x.date)} · ${x.raw_value} → ${x.points}</span><span><button data-review="${x.id}" data-decision="approved">${t('approved')}</button> <button class="danger" data-review="${x.id}" data-decision="rejected">${t('rejected')}</button></span></div>`).join('')||t('empty')}</section>`:''}
 ${!active.length?`<p class="warn">${t('noCriteria')}</p>`:''}
 ${teachers.map(p=>{const scores=state.points.filter(x=>x.profile_id===p.id);const total=approvedTotal(scores.filter(x=>x.date.slice(0,7)===state.pointDate.slice(0,7)),setting('points_monthly_cap'));return `<section class="card"><h3>${safe(p.full_name)}</h3>${principal?`<button type="button" class="secondary" data-teachervisit="${p.id}" data-lock="${!state.pointVisits.some(v=>v.profile_id===p.id&&v.locked)}" ${finalized?'disabled':''}>${t(state.pointVisits.some(v=>v.profile_id===p.id&&v.locked)?'unlockVisit':'lockVisit')}</button>`:visitLockedFor(p)?`<p class="warn">${t('locked')}</p>`:''}<p>${t('approved')}: ${total} · ${t('pending')}: ${scores.filter(x=>x.status==='pending').length}</p><div class="grid">${active.map(rule=>{const existing=scoreForPeriod(scores,p.id,rule,state.pointDate),canEdit=!finalized&&(principal||state.pointDate===karachiDate()&&!visitLockedFor(p)&&rule.entry_mode==='teacher_submit'&&p.id===state.profile.id&&(!existing||existing.status==='pending'&&existing.source==='teacher'));return `<div class="card"><b>${safe(lang==='ur'?rule.label_ur:rule.label_en)}</b> · ${safe(rule.max_points??t('noCap'))} (${safe(rule.formula_type||'manual')})<p>${existing?`${existing.points} · ${t(existing.status)}${existing.source==='principal_blank'?' · '+t('principalEntry'):''}`:t('missing')}</p>${rule.frequency==='per_update'&&!finalized&&(principal||state.pointDate===karachiDate()&&!visitLockedFor(p)&&rule.entry_mode==='teacher_submit')?`<form class="updateForm" data-profile="${p.id}" data-criterion="${safe(rule.criterion_key)}"><label>${t('percent')}<input name="raw" type="number" min="0" max="100" step="0.01" required></label><label>${t('updateDescription')}<input name="details" maxlength="1000" required></label><button>${t('addUpdate')}</button></form><small>${scores.filter(x=>x.criterion_key===rule.criterion_key&&x.date===state.pointDate).map(x=>`${safe(x.note||'')} (${x.status})`).join('، ')}</small>`:rule.frequency==='per_duty'&&!finalized&&(principal||state.pointDate===karachiDate()&&!visitLockedFor(p)&&rule.entry_mode==='teacher_submit')?`<form class="dutyForm" data-profile="${p.id}" data-criterion="${safe(rule.criterion_key)}"><label>${t('dutyDescription')}<input name="details" maxlength="1000" required></label><button>${t('addDuty')}</button></form><small>${scores.filter(x=>x.criterion_key===rule.criterion_key&&x.date===state.pointDate).map(x=>`${safe(x.note||'')} (${x.status})`).join('، ')}</small>${principal?scores.filter(x=>x.criterion_key===rule.criterion_key&&x.date===state.pointDate&&x.event_key!=='main').map(x=>`<button type="button" data-observeevent="${x.id}">${t('observeEvent')} #${x.id}</button>`).join(''):''}`:canEdit?`<form class="pointForm" data-profile="${p.id}" data-criterion="${safe(rule.criterion_key)}"><label>${rule.formula_type==='scout'?t('scoutCount'):rule.formula_type==='leave'?t('leaveCount'):rule.formula_config?.multiply_by_input?t('studentCount'):rule.input_type==='percent'?t('percent'):rule.input_type==='amount'?t('amount'):t('rawScore')}<input type="number" name="score" min="0" ${rule.formula_type==='scout'?`max="${safe(rule.formula_config?.required_students)}"`:rule.input_type==='percent'?`max="100"`:rule.input_type==='yes_no'?`max="1"`:rule.formula_type==='manual'?`max="${safe(rule.max_points)}"`:''} step="${['count','yes_no','choice'].includes(rule.input_type)?'1':'0.01'}" value="${existing?.raw_value??''}" required></label><p class="scorePreview"></p><label>${t('note')}<input name="details" value="${safe(existing?.note||'')}"></label><button>${t('submit')}</button></form>`:''}${principal&&existing?.status==='pending'&&!finalized?`<div class="actions"><button data-review="${existing.id}" data-decision="approved">${t('approved')}</button><button data-review="${existing.id}" data-decision="rejected" class="danger">${t('rejected')}</button></div>`:''}</div>`}).join('')}</div></section>`}).join('')}`;
}
async function loadRoster(){
 const allowed=state.rows.map(r=>r.id);
 if(!allowed.includes(Number(state.rosterClass)))state.rosterClass=allowed[0]||null;
 if(!state.rosterClass){state.roster=[];state.evidence=[];return;}
 const [roster,evidence]=await Promise.all([
  db.from('student_roster').select('*').eq('class_id',state.rosterClass).order('roll_number'),
  db.storage.from('assembly-evidence').list(`${state.rosterClass}/${state.date}`,{limit:100})
 ]);
 state.roster=check(roster);
 // Storage list on the date prefix returns folders for each uploader.
 state.evidence=check(evidence);
}
function rosterView(){
 const allowed=state.rows;
 const locked=!isPrincipal(state.profile)&&(state.attendanceTeacherVisit||state.visits.some(v=>v.class_id===state.rosterClass&&v.locked));
 return `<h2>${t('rosterEvidence')}</h2>${dateBar()}<label>${t('allClasses')}<select id="rosterClass">${allowed.map(c=>`<option value="${c.id}" ${c.id===Number(state.rosterClass)?'selected':''}>${safe(lang==='ur'?c.label_ur:c.label_en)}</option>`).join('')}</select></label>${state.rosterClass?`<section class="card"><h3>${t('roster')}</h3><p class="warn">${t('privacyNotice')}</p>${locked?`<p class="warn">${t('locked')}</p>`:`<form id="rosterForm"><label>${t('rollNumber')}<input name="roll_number" maxlength="40" required></label><label>${t('studentName')}<input name="student_name" maxlength="150" required></label><button>${t('save')}</button></form>`}<div class="tablewrap"><table><thead><tr><th>${t('rollNumber')}</th><th>${t('studentName')}</th><th>${t('status')}</th></tr></thead><tbody>${state.roster.map(r=>`<tr><td>${safe(r.roll_number)}</td><td>${safe(r.student_name)}</td><td><button class="secondary" ${locked?'disabled':''} data-roster="${r.id}" data-active="${!r.active}">${r.active?'Active':'Inactive'}</button></td></tr>`).join('')}</tbody></table></div></section><section class="card"><h3>${t('teacherPhoto')}</h3><p>${t('photoNotice')}</p>${locked?'':`<form id="photoForm"><label>${t('teacherPhoto')}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><button>${t('upload')}</button></form>`}<p>${t('evidence')}: ${state.evidence.map(x=>safe(x.name)).join('، ')||'—'}</p><button type="button" data-action="evidenceList" class="secondary">${t('showPhotos')}</button></section>`:''}`;
}
const roundContext={db,state,render:()=>render(),entryCard:r=>entryCard(r),dateBar:()=>dateBar(),reload:async all=>{if(!navigator.onLine)return;if(all)await refresh();else await loadPoints();}};
const menu=items=>`<div class="grid">${items.map(([v,l])=>`<button data-view="${v}">${l}</button>`).join('')}</div>`;
function principalView(){const v=state.view;if(v==='home')return roundView(roundContext);if(v==='ranking')return rankingView(roundContext);
 if(v==='reports')return menu([['register',t('register')],['summary',t('summary')],['fullReport','Full report'],['discrepancies',t('discrepancies')],['points',t('points')]]);
 if(v==='more')return menu([['dashboard',t('dashboard')],['roster',t('rosterEvidence')],['settings',t('settings')]])+`<button class="secondary" data-action="logout">${t('logout')}</button>`;
 return homeView();}
function shell(content){const principal=isPrincipal(state.profile);return `<header class="appbar"><h1>${safe(setting('school_name')||'روزنامچہ حاضری')}</h1><button data-action="language">${lang==='ur'?'English':'اردو'}</button></header><nav>${principal?menu([['home',lang==='ur'?'راؤنڈ':'Round'],['ranking',lang==='ur'?'درجہ بندی':'Ranking'],['reports',lang==='ur'?'رپورٹس':'Reports'],['more',lang==='ur'?'مزید':'More']]):`<button data-view="home">${t('myClasses')}</button><button data-view="points">${t('points')}</button><button data-view="roster">${t('rosterEvidence')}</button><button class="secondary" data-action="logout">${t('logout')}</button>`}</nav><main>${state.error?`<div class="error" role="alert">${safe(state.error)}</div>`:''}${content}</main><div class="status" id="status" role="status">${statusText()}</div><dialog id="entryDialog"></dialog>`;}
function render(){
 app.dataset.ready='true';
 if(!db){app.innerHTML=`<main class="login card"><h2>روزنامچہ حاضری</h2><p>Configure Supabase to start. Copy <code>.env.example</code> to <code>.env</code> and enter the project URL and public anon key. See README.md.</p></main>`;return;}
 if(!state.ready){app.innerHTML='<main>Loading…</main>';return;}
 if(!state.profile){app.innerHTML=`<header class="appbar"><h1>روزنامچہ حاضری</h1><button data-action="language">${lang==='ur'?'English':'اردو'}</button></header><main class="login card"><h2>${t('login')}</h2>${state.error?`<div class="error">${safe(state.error)}</div>`:''}<form id="loginForm" autocomplete="off"><p class="warn">Principal account: use the <b>Principal sign in</b> button. It ignores a browser-saved username such as “admin”. If the password box autofills an old password, clear it and enter your current password last.</p><label>${t('username')}<input name="username" value="principal" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><label>${t('pin')}<input name="password" type="password" autocomplete="new-password" data-lpignore="true" required></label><div class="actions"><button type="submit" name="login_role" value="principal">Principal sign in</button><button type="submit" name="login_role" value="teacher" class="secondary">Teacher sign in</button></div></form></main>`;return;}
 app.innerHTML=shell(state.view==='roster'?rosterView():state.view==='points'?scoringView():state.view==='settings'&&isPrincipal(state.profile)?settingsView():state.view==='register'&&isPrincipal(state.profile)?registerView():state.view==='summary'&&isPrincipal(state.profile)?summaryView():state.view==='fullReport'&&isPrincipal(state.profile)?fullReportView():state.view==='discrepancies'&&isPrincipal(state.profile)?discrepancyView():isPrincipal(state.profile)?principalView():homeView());
}
function dateBar(){return `<div class="row"><label>${t('date')}${inputDate('datePicker')}</label><span class="badge">${displayDate(state.date)}</span></div>`;}
function visitLocked(cid){return state.visits.some(v=>v.class_id===cid&&v.locked)||(!isPrincipal(state.profile)&&state.attendanceTeacherVisit);}
function verificationMark(entry){return entry?.verification==='verified'?'✓':entry?.verification==='corrected'?'✗':entry?.source==='principal_on_behalf'?'*':'';}
function entryCard(r){return `<div class="card"><div class="space"><h3>${safe(lang==='ur'?r.label_ur:r.label_en)}</h3><span class="badge">${r.entry?.source==='principal_on_behalf'?t('principalEntry'):r.entry?t('synced'):t('missing')} ${verificationMark(r.entry)}</span></div><p class="muted">${safe(r.incharge_name)} · ${t('strength')}: <b>${r.strength??t('missingStrength')}</b></p>${r.entry?`<p>${t('present')}: <b>${r.entry.present}</b> · ${t('absent')}: <b>${r.strength-r.entry.present}</b> · ${t('percent')}: <b>${pct(r.entry.present,r.strength)}%</b></p>`:''}${(r.entry?.locked_by_principal||visitLocked(r.id))&&!isPrincipal(state.profile)?`<p class="warn">${t('locked')}</p>`:''}${isPrincipal(state.profile)||(!r.entry?.locked_by_principal&&!visitLocked(r.id)&&state.date===karachiDate())?`<button data-entry="${r.id}" ${r.strength===null||!!state.finalization?.finalized_at?'disabled':''}>${t('enter')}</button>`:''}${isPrincipal(state.profile)?`<button class="secondary" data-visit="${r.id}" data-lock="${!visitLocked(r.id)}" ${state.finalization?.finalized_at?'disabled':''}>${visitLocked(r.id)?t('unlockVisit'):t('lockVisit')}</button>`:''}</div>`;}
function homeView(){
 const principal=isPrincipal(state.profile),rs=state.rows,done=rs.filter(r=>r.entry),missing=rs.filter(r=>!r.entry),sum=totals(rs),statuses={verified:done.filter(r=>r.entry.verification==='verified').length,corrected:done.filter(r=>r.entry.verification==='corrected').length,notChecked:done.filter(r=>r.entry.verification==='not_checked').length};
 return `<h2>${principal?t('dashboard'):t('myClasses')}</h2>${!principal&&state.noticeEntries.length?`<div class="card"><h3>Principal updates</h3>${state.noticeEntries.map(n=>`<p class="warn">${safe(state.classes.find(c=>c.id===n.class_id)?.label_ur||'')} · ${displayDate(n.date)} — ${n.verification==='corrected'?`Principal corrected: ${n.teacher_reported_present} → ${n.present}`:n.verification==='verified'?t('verified'):`${t('principalEntry')}: ${n.present}`}</p>`).join('')}</div>`:''}${dateBar()}${state.schoolDay?.is_working===false?`<div class="warn">${t('holiday')}: ${safe(state.schoolDay.note||'')}</div>`:''}${principal?`<div class="grid"><div class="card"><div class="muted">${t('complete')}</div><div class="stat">${done.length} / ${rs.length}</div></div><div class="card"><div class="muted">${t('percent')}</div><div class="stat">${pct(sum.present,sum.countedStrength)}%</div><small>Submitted classes only · ${sum.submitted}</small></div></div><div class="grid"><div class="card">This week <div class="stat">${state.dashboard?.week??'—'}%</div></div><div class="card">This month <div class="stat">${state.dashboard?.month??'—'}%</div></div></div><div class="card"><h3>Last 30 days</h3>${trendChart(state.dashboard?.byDay||[])}</div><div class="card">${t('verified')}: ${statuses.verified} · ${t('corrected')}: ${statuses.corrected} · ${t('notChecked')}: ${statuses.notChecked} <button class="secondary" data-view="discrepancies">${t('report')}</button></div><div class="actions"><button data-view="register">${t('register')}</button><button data-action="print">${t('print')}</button></div><h3>${t('missing')} (${missing.length})</h3><div class="grid">${missing.map(r=>entryCard(r)+reminder(r)).join('')||`<p class="success">${t('complete')}</p>`}</div><h3>Highest 5 / Lowest 5</h3><div class="grid"><div class="card">${[...done].sort((a,b)=>pct(b.entry.present,b.strength)-pct(a.entry.present,a.strength)).slice(0,5).map(r=>`<p>${safe(r.label_ur)} · ${pct(r.entry.present,r.strength)}%</p>`).join('')}</div><div class="card">${[...done].sort((a,b)=>pct(a.entry.present,a.strength)-pct(b.entry.present,b.strength)).slice(0,5).map(r=>`<p>${safe(r.label_ur)} · ${pct(r.entry.present,r.strength)}%</p>`).join('')}</div></div><h3>${t('allClasses')}</h3>`:''}<div class="grid">${(principal?done:rs).map(entryCard).join('')||`<p>${t('empty')}</p>`}</div>`;
}
async function fetchAll(table){const all=[];for(let from=0;;from+=1000){const rows=check(await db.from(table).select('*').range(from,from+999));all.push(...rows);if(rows.length<1000)return all;}}
function reminder(r){const assignment=state.assignments.find(a=>a.class_id===r.id),phone=state.profiles.find(p=>p.id===assignment?.profile_id)?.phone?.replace(/\D/g,'');if(!phone)return '';const msg=encodeURIComponent(`Please submit attendance for ${r.label_en} on ${displayDate(state.date)}. ${setting('school_name')}`);return `<a href="https://wa.me/${safe(phone)}?text=${msg}" target="_blank" rel="noopener">${t('reminder')} · ${safe(r.label_en)}</a>`;}
async function loadDashboard(){
 const today=karachiDate(),start=new Date(Date.parse(today+'T00:00:00Z')-29*86400000).toISOString().slice(0,10);
 const entries=await fetchRange('daily_attendance','date',start,today);
 const byDay=isoDays(start,today).map(date=>{const rows=entries.filter(e=>e.date===date),present=rows.reduce((n,e)=>n+e.present,0),strength=rows.reduce((n,e)=>n+e.strength_snapshot,0);return {date,percent:strength?pct(present,strength):null,present,strength};});
 const aggregate=rows=>{const known=rows.filter(r=>r.percent!==null),present=known.reduce((n,r)=>n+r.present,0),strength=known.reduce((n,r)=>n+r.strength,0);return strength?pct(present,strength):null;};
 const current=new Date(today+'T00:00:00Z'),monday=new Date(current);monday.setUTCDate(current.getUTCDate()-(current.getUTCDay()+6)%7);
 state.dashboard={byDay,week:aggregate(byDay.filter(r=>r.date>=monday.toISOString().slice(0,10))),month:aggregate(byDay.filter(r=>r.date.slice(0,7)===today.slice(0,7)))};
}
function trendChart(days){const plotted=days.filter(x=>x.percent!==null);if(!plotted.length)return `<p>${t('empty')}</p>`;const w=420,h=100,points=days.map((x,i)=>x.percent===null?null:`${Math.round(i*w/Math.max(1,days.length-1))},${h-Math.round(x.percent)}`).filter(Boolean).join(' ');return `<svg role="img" aria-label="Last 30 days attendance trend" viewBox="0 0 420 110" style="width:100%;height:130px;background:#f1f7f2"><line x1="0" y1="100" x2="420" y2="100" stroke="#8db2a2"/><polyline fill="none" stroke="#155c4c" stroke-width="3" points="${points}"/></svg>`;}
async function fetchRange(table,column,start,end,secondary='class_id'){const all=[];for(let from=0;;from+=1000){const rows=check(await db.from(table).select('*').gte(column,start).lte(column,end).order(column).order(secondary).range(from,from+999));all.push(...rows);if(rows.length<1000)return all;}}
async function loadReport(){
 const [start,end]=monthRange(state.month);
 const last=end>karachiDate()?karachiDate():end;
 const [entries,strengths,holidays]=await Promise.all([fetchRange('daily_attendance','date',start,end),db.from('class_strength').select('*').lte('effective_from',end),db.from('school_days').select('*').gte('date',start).lte('date',end)]);
 const days=last<start?[]:isoDays(start,last).filter(d=>{
  const override=check(holidays).find(h=>h.date===d);
  return override?override.is_working:!(setting('weekend_days')||[0]).includes(new Date(`${d}T00:00:00Z`).getUTCDay());
 });
 const data=check(strengths),blocks=blocksForMonth(state.month,setting('summary_block_period'));
 const groups=summarize(state.classes,state.assignments,state.profiles,entries,data,days,blocks,setting('summary_aggregation'));
 const gaps=discrepancies(entries,state.assignments,state.profiles,state.classes);
 const missing=days.flatMap(date=>state.classes.filter(c=>!entries.some(e=>e.class_id===c.id&&e.date===date)).map(c=>`${date} ${c.label_ur}`));
 state.report={days,entries,strengths:data,holidays:check(holidays),blocks,groups,gaps,missing};
}
function reportHeader(){return `<label>${t('month')}<input id="monthPicker" type="month" value="${safe(state.month)}"></label>${state.report?.missing.length?`<p class="warn">${t('incomplete')}: ${state.report.missing.length} class-days ${safe(state.report.missing.slice(0,10).join('، '))}${state.report.missing.length>10?'…':''}</p>`:`<p class="success">${t('complete')}</p>`}`;}
function fullReportView(){return `<h2>Full report</h2><form id="fullReportForm" class="card"><label>Period<select name="period"><option value="day">Day</option><option value="week">Week from date</option><option value="month" selected>Month</option><option value="custom">Custom range</option></select></label><label>From / reference date${inputDate('reportStart',state.fullRange?.start||state.date)}</label><label>To (custom range only)${inputDate('reportEnd',state.fullRange?.end||state.date)}</label><button>Build report</button></form>${state.fullReport?`<div class="card"><h3>${displayDate(state.fullReport.start)} — ${displayDate(state.fullReport.end)}</h3><p>${state.fullReport.daily.length} ${t('workingDay')} · ${t('percent')}: ${state.fullReport.average}% · ${state.fullReport.missing.length} missing class-days</p>${state.fullReport.missing.length?`<p class="warn">INCOMPLETE: ${safe(state.fullReport.missing.slice(0,15).join('، '))}${state.fullReport.missing.length>15?'…':''}</p>`:`<p class="success">${t('complete')}</p>`}<div class="actions"><button data-action="fullPrint">${t('print')}</button><button data-action="fullExcel">${t('excel')}</button></div><p>Cover · school summary · class grid · incharge summary · verification · teacher totals · signature.</p></div>`:''}`;}
async function loadFullReport(start,end){
 if(end>karachiDate())throw Error('Choose a period ending today or earlier');
 const calendar=isoDays(start,end),[entries,strengths,holidays,points]=await Promise.all([
  fetchRange('daily_attendance','date',start,end),db.from('class_strength').select('*').lte('effective_from',end),db.from('school_days').select('*').gte('date',start).lte('date',end),fetchRange('teacher_points','date',start,end,'id')
 ]);
 const days=calendar.filter(d=>{const override=check(holidays).find(h=>h.date===d);return override?override.is_working:!(setting('weekend_days')||[0]).includes(new Date(`${d}T00:00:00Z`).getUTCDay());});
 const attendanceRule=state.scoringRules.find(r=>r.criterion_key==='attendance'&&r.active&&r.entry_mode==='automatic');
 const autoPoints=attendanceRule?state.profiles.filter(p=>p.role==='teacher').flatMap(p=>days.map(date=>teacherAttendanceScore(p.id,date,state.assignments,entries,attendanceRule,setting('points_multiclass_aggregation')||'average')).filter(Boolean)):[];
 state.fullReport=buildFullData({classes:state.classes,assignments:state.assignments,profiles:state.profiles,entries,strengths:check(strengths),days,start,end,school:setting('school_name'),emis:setting('emis'),generatedBy:state.profile.full_name,points:[...points,...autoPoints],monthlyCap:setting('points_monthly_cap')});
 state.fullRange={start,end};
}
function summaryView(){if(!state.report)return `<h2>${t('summary')}</h2>${reportHeader()}<p>Loading…</p>`;const groups=state.sortLowest?[...state.report.groups].sort((a,b)=>(a.blocks.at(-1)?.class.percent??100)-(b.blocks.at(-1)?.class.percent??100)):state.report.groups;
 return `<h2>${t('summary')}</h2>${reportHeader()}<p>${state.report.days.length} ${t('workingDay')} · ${t('aggregation')}: ${t(setting('summary_aggregation')==='total'?'sum':'average')}</p><div class="actions"><button class="secondary" data-action="lowest">Lowest first ${state.sortLowest?'✓':''}</button><button data-action="summaryPrint">${t('print')}</button><button data-action="summaryExcel">${t('excel')}</button></div><div class="tablewrap">${summaryTable(groups,state.report.blocks)}</div>`;
}
function discrepancyView(){if(!state.report)return `<h2>${t('discrepancies')}</h2>${reportHeader()}<p>Loading…</p>`;return `<h2>${t('discrepancies')}</h2>${reportHeader()}<div class="actions"><button data-action="discrepancyPrint">${t('print')}</button><button data-action="discrepancyExcel">${t('excel')}</button></div><div class="tablewrap">${discrepancyTable(state.report.gaps)}</div>`;}
function registerView(){const rs=state.rows,sum=totals(rs),missing=rs.filter(r=>!r.entry||r.strength===null);return `<h2>${t('register')}</h2>${dateBar()}${state.schoolDay?.is_working===false?`<p class="warn">${t('holiday')}: ${safe(state.schoolDay.note||'')}</p>`:''}<div class="${missing.length?'warn':'success'}">${missing.length?`${t('incomplete')}: ${missing.map(r=>safe(r.label_ur)).join('، ')}`:t('complete')}${state.pending?`<br>${t('exportWarning')}`:''}</div>${state.finalization?.finalized_at?`<p class="badge">${t('finalize')} · ${t('revision')} ${state.finalization.revision}</p>`:state.finalization?.revision>1?`<p class="badge">${t('revision')} ${state.finalization.revision}</p>`:''}<div class="actions"><button data-action="print">${t('print')}</button><button data-action="excel">${t('excel')}</button><button class="secondary" data-action="backup">${t('backup')}</button><button class="${state.finalization?.finalized_at?'danger':'secondary'}" data-action="finalize" ${missing.length&&!state.finalization?.finalized_at?'disabled':''}>${state.finalization?.finalized_at?t('reopen'):t('finalize')}</button></div><div class="tablewrap"><table><thead><tr><th>جماعت مع فریق</th><th>${t('strength')}</th><th>${t('absent')}</th><th>${t('present')}</th><th>${t('percent')}</th><th>${t('incharge')}</th><th>${t('status')}</th></tr></thead><tbody>${rs.map(r=>`<tr class="${r.entry?'':'missing'}"><td><button class="secondary" data-entry="${r.id}" ${r.strength===null||!!state.finalization?.finalized_at?'disabled':''}>${safe(r.label_ur)}</button></td><td>${r.strength??'—'}</td><td>${r.entry?r.strength-r.entry.present:'—'}</td><td>${r.entry?.present??'—'}</td><td>${r.entry?pct(r.entry.present,r.strength)+'%':'—'}</td><td>${safe(r.incharge_name)}</td><td>${verificationMark(r.entry)} ${r.entry?t('synced'):t('missing')}</td></tr>`).join('')}<tr><th>${t('total')}</th><th>${sum.strength}</th><th>${sum.absent}</th><th>${sum.present}</th><th>${pct(sum.present,sum.countedStrength)}%</th><td colspan="2">${sum.submitted}/${rs.length}</td></tr></tbody></table></div>`;}
function settingsView(){return `<h2>${t('settings')}</h2><form class="card" id="schoolForm"><h3>${t('school')}</h3><label>${t('school')}<input name="school_name" value="${safe(setting('school_name'))}" required></label><label>${t('emis')}<input name="emis" value="${safe(setting('emis'))}" required></label><label>${t('title')}<input name="principal_title" value="${safe(setting('principal_title'))}" required></label><label>${t('cutoff')}<input type="time" name="teacher_cutoff" value="${safe(setting('teacher_cutoff'))}" required></label><label>${t('threshold')} (%)<input type="number" min="0" max="100" name="low_attendance_threshold" value="${safe(setting('low_attendance_threshold'))}"></label><label>${t('weekend')} (0=Sun, 6=Sat)<input name="weekend_days" value="${safe((setting('weekend_days')||[0]).join(','))}"></label><label>${t('aggregation')}<select name="summary_aggregation"><option value="average" ${setting('summary_aggregation')==='average'?'selected':''}>${t('average')}</option><option value="total" ${setting('summary_aggregation')==='total'?'selected':''}>${t('sum')}</option></select></label><label>${t('multiclassAggregation')}<select name="points_multiclass_aggregation"><option value="average" ${setting('points_multiclass_aggregation')==='average'?'selected':''}>${t('average')}</option><option value="total" ${setting('points_multiclass_aggregation')==='total'?'selected':''}>${t('sum')}</option></select></label><label>${t('showRank')}<select name="show_teacher_rank"><option value="false" ${!setting('show_teacher_rank')?'selected':''}>${t('disabled')}</option><option value="true" ${setting('show_teacher_rank')?'selected':''}>${t('enabled')}</option></select></label><label>Summary blocks<select name="summary_block_period"><option value="weekly" ${setting('summary_block_period')==='weekly'?'selected':''}>Four weeks</option><option value="range" ${setting('summary_block_period')==='range'?'selected':''}>Whole month</option></select></label><label>${t('assembly')}<select name="assembly_enabled"><option value="false" ${!setting('assembly_enabled')?'selected':''}>Off</option><option value="true" ${setting('assembly_enabled')?'selected':''}>On</option></select></label><label>${t('monthlyCap')} (${t('emptyUncapped')})<input type="number" min="0" step="0.01" name="points_monthly_cap" value="${safe(setting('points_monthly_cap')??'')}"></label><button>${t('save')}</button></form>${rubricEditor()}<div class="card"><h3>${t('holiday')}</h3><form id="holidayForm"><label>${t('date')}${inputDate('holidayDate')}</label><label>${t('holiday')}<select name="is_working"><option value="false">Holiday</option><option value="true">Working</option></select></label><label>${t('note')}<input name="note"></label><button>${t('save')}</button></form></div><div class="card"><h3>${t('allClasses')}</h3><p>${t('changeStrength')}: effective-dated; old entries retain their snapshot. 9-B / 9-D require a real strength.</p>${state.classes.map(c=>{const s=state.rows.find(r=>r.id===c.id)?.strength;return `<details><summary>${safe(c.label_ur)} · ${s??t('missingStrength')} · ${safe(nameFor(c))}</summary><form class="strengthForm" data-class="${c.id}"><label>${t('changeStrength')}<input type="number" name="strength" min="0" required></label><label>${t('effective')}${inputDate('effective'+c.id)}</label><button>${t('save')}</button></form><label>${t('assign')}<select class="assignSelect" data-class="${c.id}"><option value="">+ ${t('assign')}</option>${state.profiles.filter(p=>p.role==='teacher').map(p=>`<option value="${p.id}" ${state.assignments.some(a=>a.class_id===c.id&&a.profile_id===p.id)?'disabled':''}>${safe(p.full_name)}</option>`).join('')}</select></label><div>${state.assignments.filter(a=>a.class_id===c.id).map(a=>`<span class="badge">${safe(state.profiles.find(p=>p.id===a.profile_id)?.full_name||'')} <button type="button" class="danger" data-remove-assignment="${c.id}:${a.profile_id}">×</button></span>`).join('')}</div><small>One class can have multiple incharges.</small></details>`}).join('')}</div><div class="card"><h3>${t('users')}</h3><button type="button" class="secondary" data-action="changeOwnPassword">Change my password</button><form id="createUser"><label>${t('username')}<input name="username" minlength="3" maxlength="40" autocomplete="off" required></label><label>${t('name')}<input name="full_name" required></label><label>${t('designation')}<input name="designation"></label><label>${t('phone')}<input name="phone" inputmode="tel"></label><label>${t('role')}<select name="role"><option value="teacher">Teacher</option><option value="principal">Principal</option></select></label><label>${t('pin')} (6+)<input name="password" type="password" minlength="6" autocomplete="new-password" required></label><button>${t('newUser')}</button></form><hr>${state.profiles.map(p=>`<div class="space"><span>${safe(p.full_name)} · ${safe(p.username)}</span><button class="secondary" data-reset="${p.id}">${t('resetPin')}</button></div>`).join('')}</div>`;}
function openEntry(id){const r=state.rows.find(x=>x.id===Number(id));if(!r||r.strength===null)return;const principal=isPrincipal(state.profile);const dialog=document.querySelector('#entryDialog');dialog.innerHTML=`<h2>${safe(r.label_ur)} · ${displayDate(state.date)}</h2><p>${t('strength')}: <b>${r.strength}</b> · ${safe(r.incharge_name)}</p>${r.entry?.locked_by_principal?`<p class="warn">${t('locked')}</p>`:''}<form id="entryForm" data-class="${r.id}"><label class="row"><input type="checkbox" name="absentMode"> ${t('mode')}</label><label id="countLabel">${t('present')}</label><input id="count" name="count" type="number" inputmode="numeric" min="0" max="${r.strength}" required value="${r.entry?.present??''}" autofocus><p id="calculated" class="success"></p>${setting('assembly_enabled')?`<label>${t('assembly')}<input type="number" name="assembly_present" inputmode="numeric" min="0" max="${r.strength}" value="${r.entry?.assembly_present??''}"></label>`:''}${principal&&r.entry?.locked_by_principal?`<button type="button" class="secondary" data-unlock="${r.id}">Unlock for teacher</button>`:''}${principal?`<label>${t('note')}<textarea name="note">${safe(r.entry?.note||'')}</textarea></label>`:''}<div class="actions"><button type="submit">${t('submit')}</button><button type="button" class="secondary" data-action="close">${t('cancel')}</button></div></form>${principal&&r.entry?.source==='teacher'?`<div class="actions"><button type="button" data-verify="verified" data-class="${r.id}">${t('verified')}</button><button type="button" class="danger" data-verify="corrected" data-class="${r.id}">${t('corrected')}</button></div>${r.entry.verification==='corrected'?`<p class="warn">${t('present')}: ${r.entry.teacher_reported_present} → ${r.entry.present}</p>`:''}`:''}`;dialog.showModal();dialog.querySelector('#count').focus();updateCalc();}
function updateCalc(){const form=document.querySelector('#entryForm');if(!form)return;const r=state.rows.find(x=>x.id===Number(form.dataset.class)),raw=form.elements.count.value,mode=form.elements.absentMode.checked;document.querySelector('#countLabel').textContent=t(mode?'absent':'present');if(raw===''){document.querySelector('#calculated').textContent='';return;}const count=Number(raw),present=mode?r.strength-count:count;document.querySelector('#calculated').innerHTML=`${t('present')}: ${present} · ${t('absent')}: ${r.strength-present} · ${t('percent')}: ${pct(present,r.strength)}%${pct(present,r.strength)<Number(setting('low_attendance_threshold')??50)?`<br><b>⚠ ${t('threshold')}</b>`:''}`;}
async function flush(){if(!db||!state.profile||!navigator.onLine)return;try{const errors=await syncQueue(db,state.profile.id);await updatePending();if(errors.length)notice(`Sync failed: ${errors.join('; ')}`);else if(state.pending===0){await loadRows();if(isPrincipal(state.profile))await loadDashboard();render();}else setTimeout(flush,0);}catch(e){err(e);}}
window.addEventListener('online',flush);
app.addEventListener('click',async e=>{const btn=e.target.closest('button');if(!btn)return;try{
 if(btn.dataset.action==='language'){setLanguage(lang==='ur'?'en':'ur');render();}
 if(btn.dataset.action==='logout'){const id=state.profile.id;check(await db.auth.signOut());for(const k of Object.keys(localStorage))if(k.startsWith(`school:${id}:`))localStorage.removeItem(k);state.profile=null;state.view='home';render();}
 if(btn.dataset.view){state.view=btn.dataset.view;if(state.view==='ranking'){render();await loadRanking(roundContext);}if(['summary','discrepancies'].includes(state.view))await loadReport();if(state.view==='roster')await loadRoster();if(state.view==='points')await loadPaperSheet();render();}
 if(btn.dataset.entry)openEntry(btn.dataset.entry);
 if(btn.dataset.observeevent){const point=state.points.find(x=>x.id===Number(btn.dataset.observeevent));if(!point)return;const decision=prompt(t('eventDecision'),point.status);if(decision===null)return;if(!['approved','rejected'].includes(decision))throw Error('Choose approved or rejected');const reason=prompt(t('observation'),point.note||'');if(reason===null)return;if(!reason.trim())throw Error('Observation required');check(await db.rpc('principal_observe_point_event',{point_id:point.id,decision,reason}));await loadPoints();await loadPaperSheet();render();}
 if(btn.dataset.teachervisit){if(!confirm(btn.dataset.lock==='true'?t('lockVisit')+'?':t('unlockVisit')+'?'))return;check(await db.rpc('set_teacher_visit_lock',{target_profile:btn.dataset.teachervisit,target_date:state.pointDate,should_lock:btn.dataset.lock==='true'}));await loadPoints();render();}
 if(btn.dataset.visit){if(!confirm(btn.dataset.lock==='true'?t('lockVisit')+'?':t('unlockVisit')+'?'))return;check(await db.rpc('set_visit_lock',{cid:Number(btn.dataset.visit),target_date:state.date,should_lock:btn.dataset.lock==='true'}));await loadRows();render();}
 if(btn.dataset.pointremark){const date=btn.dataset.pointremark,previous=state.sheetRemarks.find(r=>r.profile_id===state.sheetTeacher&&r.date===date)?.text||'';const text=prompt(t('note'),previous);if(text===null)return;if(text.length>1000)throw Error('Remark is too long');check(await db.from('teacher_point_remarks').upsert({profile_id:state.sheetTeacher,date,text,updated_by:state.profile.id,updated_at:new Date().toISOString()}));await loadPaperSheet();render();}
 if(btn.dataset.pointcell){const rule=state.scoringRules.find(r=>r.criterion_key===btn.dataset.pointcell);state.pointDate=scoreDate(rule.frequency,btn.dataset.day);await loadPoints();render();document.querySelector(`[data-profile="${state.sheetTeacher}"][data-criterion="${rule.criterion_key}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});}
 if(btn.dataset.roster){check(await db.from('student_roster').update({active:btn.dataset.active==='true'}).eq('id',Number(btn.dataset.roster)));await loadRoster();render();}
 if(btn.dataset.action==='evidenceList'){
  const prefix=`${state.rosterClass}/${state.date}`;
  const folders=check(await db.storage.from('assembly-evidence').list(prefix,{limit:100}));
  const files=(await Promise.all(folders.map(async folder=>{
   const path=`${prefix}/${folder.name}`;
   const {data,error}=await db.storage.from('assembly-evidence').list(path,{limit:100});
   if(error)throw error;return data.filter(f=>f.id).map(f=>`${path}/${f.name}`);
  }))).flat();
  if(!files.length){notice(t('empty'),'success');return;}
  const links=check(await db.storage.from('assembly-evidence').createSignedUrls(files,120));
  const dialog=document.querySelector('#entryDialog');
  dialog.innerHTML=`<h2>${t('teacherPhoto')}</h2><p>${t('photoNotice')}</p>${links.map((x,i)=>x.error?`<p>${safe(x.error.message)}</p>`:`<figure><img src="${safe(x.signedUrl)}" alt="${t('teacherPhoto')}" style="max-width:100%;max-height:50vh"><figcaption>${safe(files[i].split('/').slice(0,3).join(' / '))}</figcaption></figure>`).join('')}<button data-action="close">${t('cancel')}</button>`;
  dialog.showModal();
 }
 if(btn.dataset.review){const point=[...state.points,...state.sheetPoints].find(p=>p.id===Number(btn.dataset.review));if(!point)return;const decision=btn.dataset.decision;let approved_score=null,reason=null;if(decision==='approved'){const rule=state.scoringRules.find(r=>r.criterion_key===point.criterion_key);if(rule?.formula_type==='manual'){const input=prompt(`${t('approved')} ${t('points')}`,String(point.points));if(input===null)return;if(input.trim()===''||!Number.isFinite(Number(input)))throw Error('Enter a valid score');approved_score=Number(input);}else if(!confirm(`${t('approved')} ${point.points}?`))return;}else {reason=prompt(t('note')+' / '+t('rejected'));if(reason===null)return;}check(await db.rpc('review_points',{point_id:point.id,decision,approved_score,reason}));await loadPoints();if(state.view==='points')await loadPaperSheet();render();}
 if(btn.dataset.rule){check(await db.from('scoring_rules').update({active:btn.dataset.enable==='true'}).eq('criterion_key',btn.dataset.rule));await loadPoints();render();}
 if(['sheetPrint','sheetExcel'].includes(btn.dataset.action)){
  const sheet=state.sheet;if(!sheet)throw Error('Choose a teacher and month');
  const teacher=state.profiles.find(p=>p.id===sheet.teacher)?.full_name||state.profile.full_name;
  if(btn.dataset.action==='sheetPrint'){
   const css='<style>@page{size:A4 landscape;margin:8mm}table.paperSheet{font:7px Urdu,serif;table-layout:fixed}table.paperSheet td,table.paperSheet th{padding:1px;overflow-wrap:anywhere}table.paperSheet th:first-child{width:20mm}</style>';
   printDocument(`${setting('school_name')} — ${t('monthlySheet')}`,`${teacher} · ${sheet.month} · ${t('total')}: ${sheet.total}`,css+paperSheetTable(sheet,false),setting('principal_title'));
  }else{
   const XLSX=await import('xlsx'),wb=XLSX.utils.book_new();
   const header=[t('date'),...sheet.rules.map(r=>lang==='ur'?r.label_ur:r.label_en),t('note'),t('total')];
   const data=sheet.rows.map(row=>[row.date,...row.cells.map(c=>c?`${c.points}${c.pending?' (pending)':''}`:''),row.remark,row.running]);
   data.push([t('total'),...sheet.rules.map((_,i)=>sheet.rows.reduce((n,row)=>n+(row.cells[i]?.points||0),0)),'',sheet.total]);
   XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([header,...data]),'Teacher points');XLSX.writeFile(wb,`teacher-points-${sheet.month}-${state.profiles.find(p=>p.id===sheet.teacher)?.username||'teacher'}.xlsx`);
  }
 }
 if(btn.dataset.action==='close')document.querySelector('#entryDialog').close();
 if(btn.dataset.action==='print'){if(state.pending&&!confirm(t('exportWarning')))return;printRegister({rows:state.rows,date:state.date,settings:state.settings,finalization:{...state.finalization,finalizer:state.profiles.find(p=>p.id===state.finalization?.finalized_by)}});}
 if(btn.dataset.action==='fullPrint')printFullReport(state.fullReport);
 if(btn.dataset.action==='fullExcel')await exportFullReport(state.fullReport);
 if(btn.dataset.action==='lowest'){state.sortLowest=!state.sortLowest;render();}
 if(btn.dataset.action==='summaryPrint')printDocument(`${setting('school_name')} — ${t('summary')}`,`${state.month} · EMIS ${setting('emis')} · ${state.report.missing.length} missing class-days`,summaryTable(state.report.groups,state.report.blocks),setting('principal_title'));
 if(btn.dataset.action==='summaryExcel')await exportSummary(state.report.groups,state.report.blocks,state.month);
 if(btn.dataset.action==='discrepancyPrint')printDocument(`${setting('school_name')} — ${t('discrepancies')}`,state.month,discrepancyTable(state.report.gaps),setting('principal_title'));
 if(btn.dataset.action==='discrepancyExcel')await exportDiscrepancies(state.report.gaps,state.month);
 if(btn.dataset.action==='excel'){if(navigator.onLine)await loadRows();if(state.pending&&!confirm(t('exportWarning')))return;await downloadExcel(state.rows,state.date,state.settings);}
 if(btn.dataset.action==='finalize'){const closing=!state.finalization?.finalized_at;if(!confirm(closing?'Finalize this day? Teacher entries will close.':'Reopen this day? This creates a revision.'))return;check(await db.rpc('set_day_finalization',{target_date:state.date,finalize:closing}));await loadRows();render();}
 if(btn.dataset.action==='changeOwnPassword'){const password=prompt('Choose a new password (at least 12 characters)');if(password===null)return;if(password.length<12)throw Error('Use at least 12 characters');const again=prompt('Confirm new password');if(again!==password)throw Error('Passwords do not match');check(await db.auth.updateUser({password}));notice('Password changed. Keep your new password private.','success');}
 if(btn.dataset.action==='backup'){
  const names=['daily_attendance','attendance_audit','class_strength','classes','profiles','class_incharges','settings','day_finalization','school_days','scoring_rules','teacher_points','points_audit','student_roster','class_visits','teacher_point_remarks','teacher_point_remarks_audit','teacher_visit_locks','teacher_visit_audit','student_roster_audit'];
  const pages=await Promise.all(names.map(fetchAll));
  await downloadBackup(Object.fromEntries(pages.map((r,i)=>[['Attendance','Audit','Strength','Classes','Users','Assignments','Settings','Finalization','School days','Scoring rules','Teacher points','Points audit','Student roster','Principal visits','Point remarks','Remark audit','Teacher visits','Teacher visit audit','Roster audit'][i],r])));
 }
 if(btn.dataset.verify){const cid=Number(btn.dataset.class),entry=state.rows.find(r=>r.id===cid)?.entry;if(!entry)return;let counted_present=null,counted_assembly=null,reason=null;if(btn.dataset.verify==='corrected'){const count=prompt(`${t('counted')} (0–${entry.strength_snapshot})`);if(count===null)return;if(!/^\d+$/.test(count))throw Error('Enter a whole number');counted_present=Number(count);if(setting('assembly_enabled')&&entry.assembly_present!==null){const a=prompt(t('assembly'),String(entry.assembly_present));if(a===null)return;if(!/^\d+$/.test(a))throw Error('Enter a whole number');counted_assembly=Number(a);}reason=prompt(t('note'))||null;}else if(!confirm(t('verified')+'?'))return;check(await db.rpc('verify_attendance',{cid,target_date:state.date,decision:btn.dataset.verify,counted_present,counted_assembly,reason}));document.querySelector('#entryDialog').close();await loadRows();render();}
 if(btn.dataset.unlock){if(!confirm('Allow the teacher to edit this attendance today?'))return;check(await db.rpc('unlock_attendance',{cid:Number(btn.dataset.unlock),target_date:state.date}));document.querySelector('#entryDialog').close();await loadRows();render();}
 if(btn.dataset.removeAssignment){const [class_id,profile_id]=btn.dataset.removeAssignment.split(':');check(await db.from('class_incharges').delete().eq('class_id',Number(class_id)).eq('profile_id',profile_id));await refresh();render();}
 if(btn.dataset.reset){const password=prompt('New password (at least 6 characters)');if(password===null)return;await functionResult(await db.functions.invoke('manage-user',{body:{action:'reset',id:btn.dataset.reset,password}}));notice('Password updated','success');}
 }catch(ex){err(ex);}});
app.addEventListener('input',e=>{if(e.target.closest('#entryForm'))updateCalc();if(e.target.closest('.pointForm')){const f=e.target.closest('.pointForm'),rule=state.scoringRules.find(r=>r.criterion_key===f.dataset.criterion),out=f.querySelector('.scorePreview');try{out.textContent=`${t('points')}: ${calculateScore(rule,f.elements.score.value)}`;}catch(ex){out.textContent=ex.message;}}});
app.addEventListener('change',async e=>{try{
 if(e.target.id==='datePicker'){state.date=e.target.value;await loadRows();if(isPrincipal(state.profile)){state.pointDate=state.date;if(navigator.onLine)await loadPoints();if(state.view==='ranking')await loadRanking(roundContext);}if(state.view==='roster')await loadRoster();render();}
 if(e.target.id==='rosterClass'){state.rosterClass=Number(e.target.value);await loadRoster();render();}
 if(e.target.id==='pointMonthPicker'){state.pointMonth=e.target.value;await loadPaperSheet();render();}
 if(e.target.id==='sheetTeacher'){state.sheetTeacher=e.target.value;await loadPaperSheet();render();}
 if(e.target.id==='pointDate'){state.pointDate=e.target.value;await loadPoints();render();}
 if(e.target.id==='monthPicker'){state.month=e.target.value;await loadReport();render();}
 if(e.target.classList.contains('assignSelect')){
  const class_id=Number(e.target.dataset.class),profile_id=e.target.value;
  // Selecting a new incharge adds it. Empty selection clears all assignments for this class.
  if(profile_id)check(await db.from('class_incharges').upsert({class_id,profile_id}));
  else return;
  await refresh();render();
 }
 }catch(ex){err(ex);}});
app.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;try{
 if(f.id==='loginForm'){
  const form=new FormData(f),username=e.submitter?.value==='principal'?'principal':String(form.get('username')).trim().toLowerCase();
  const email=loginEmail(username),password=String(form.get('password'));
  check(await db.auth.signInWithPassword({email,password}));
  await load();return;
 }
 if(f.id==='rosterForm'){const x=Object.fromEntries(new FormData(f));check(await db.from('student_roster').insert({...x,class_id:state.rosterClass}));await loadRoster();render();return;}
 if(f.id==='photoForm'){
  const file=f.elements.photo.files[0],extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file?.type];
  if(!extension||file.size>5*1024*1024||file.size===0)throw Error('Choose a JPEG, PNG or WebP photo under 5 MB');
  const path=`${state.rosterClass}/${state.date}/${state.profile.id}/${crypto.randomUUID()}.${extension}`;
  check(await db.storage.from('assembly-evidence').upload(path,file,{contentType:file.type,upsert:false}));
  await loadRoster();render();return;
 }
 if(f.id==='criterionForm'||f.classList.contains('ruleForm')){const x=rulePayload(f);if(f.classList.contains('ruleForm'))check(await db.from('scoring_rules').update(x).eq('criterion_key',f.dataset.key));else check(await db.from('scoring_rules').insert({...x,criterion_key:String(new FormData(f).get('criterion_key'))}));await loadPoints();render();return;}
 if(f.classList.contains('updateForm')){const values=new FormData(f),raw=Number(values.get('raw')),details=String(values.get('details')||'').trim();check(await db.rpc('submit_scoring_update',{target_profile:f.dataset.profile,target_date:state.pointDate,update_key:crypto.randomUUID(),criterion:f.dataset.criterion,raw,details}));await loadPoints();if(state.view==='points')await loadPaperSheet();render();return;}
 if(f.classList.contains('dutyForm')){const details=String(new FormData(f).get('details')||'').trim();check(await db.rpc('submit_duty',{target_profile:f.dataset.profile,target_date:state.pointDate,duty_key:crypto.randomUUID(),criterion:f.dataset.criterion,details}));await loadPoints();if(state.view==='points')await loadPaperSheet();render();return;}
 if(f.classList.contains('pointForm')){const x=new FormData(f);check(await db.rpc('submit_points',{target_profile:f.dataset.profile,target_date:scoreDate(state.scoringRules.find(r=>r.criterion_key===f.dataset.criterion)?.frequency,state.pointDate),criterion:f.dataset.criterion,score:Number(x.get('score')),details:String(x.get('details')||'')}));await loadPoints();if(state.view==='points')await loadPaperSheet();render();return;}
 if(f.id==='entryForm'){
  const r=state.rows.find(x=>x.id===Number(f.dataset.class)),raw=f.elements.count.value;
  if(raw===''||!Number.isInteger(Number(raw)))throw Error('Enter a whole number');
  const value=Number(raw),present=f.elements.absentMode.checked?r.strength-value:value;
  if(present<0||present>r.strength)throw Error(`${t('present')} must be 0–${r.strength}`);
  if(pct(present,r.strength)<Number(setting('low_attendance_threshold')??50)&&!confirm(t('threshold')))return;
  const assembly=f.elements.assembly_present?.value;
  const payload={actor_id:state.profile.id,class_id:r.id,date:state.date,present,assembly_present:assembly===''||assembly===undefined?null:Number(assembly),note:f.elements.note?.value||null};
  await queueEntry(payload);document.querySelector('#entryDialog').close();await updatePending();
  // Show local intent pending; server result replaces it once synced.
  render();
  if(navigator.onLine)await flush();else notice(t('pendingNote'),'success');return;
 }
 if(f.id==='schoolForm'){const data=new FormData(f);if(data.get('points_monthly_cap')!==''&&(!Number.isFinite(Number(data.get('points_monthly_cap')))||Number(data.get('points_monthly_cap'))<0))throw Error('Invalid monthly cap');for(const [k,v] of data){const val=k==='points_monthly_cap'?(v===''?null:Number(v)):k==='low_attendance_threshold'?Number(v):k==='weekend_days'?v.split(',').map(x=>Number(x.trim())).filter(n=>Number.isInteger(n)&&n>=0&&n<=6):['assembly_enabled','show_teacher_rank'].includes(k)?v==='true':v;check(await db.from('settings').upsert({key:k,value:val}));}await refresh();render();return;}
 if(f.id==='fullReportForm'){const period=new FormData(f).get('period'),reference=f.querySelector('#reportStart').value;let start=reference,end=reference;if(period==='month'){[start,end]=monthRange(reference.slice(0,7));end=end>karachiDate()?karachiDate():end;}else if(period==='week'){const day=new Date(`${reference}T00:00:00Z`),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);start=day.toISOString().slice(0,10);day.setUTCDate(day.getUTCDate()+6);end=day.toISOString().slice(0,10);end=end>karachiDate()?karachiDate():end;}else if(period==='custom')end=f.querySelector('#reportEnd').value;await loadFullReport(start,end);render();return;}
 if(f.id==='holidayForm'){const data=new FormData(f);check(await db.from('school_days').upsert({date:f.querySelector('input[type=date]').value,is_working:data.get('is_working')==='true',note:data.get('note')||null}));await loadRows();render();return;}
 if(f.classList.contains('strengthForm')){const data=new FormData(f);check(await db.from('class_strength').insert({class_id:Number(f.dataset.class),strength:Number(data.get('strength')),effective_from:f.querySelector('input[type=date]').value}));await refresh();render();return;}
 if(f.id==='createUser'){const data=Object.fromEntries(new FormData(f));loginEmail(String(data.username));if(String(data.password).length<6)throw Error('Use a password with at least 6 characters');const created=await functionResult(await db.functions.invoke('manage-user',{body:{action:'create',...data}}));if(!created?.id)throw Error('Account service did not confirm creation');f.reset();try{await refresh();}catch{notice(t('accountCreatedRefresh'),'success');return;}notice(t('accountCreated'),'success');return;}
 }catch(ex){err(ex);}});
load().catch(e=>{state.ready=true;state.error=e?.message||String(e);render();});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(console.warn));
initRound(roundContext);
