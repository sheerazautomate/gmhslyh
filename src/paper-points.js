import {isoDays,monthRange} from './summary.js';
import {calculateScore} from './scoring.js';
import {scoreDate} from './points.js';
export function workingDates(month,schoolDays=[],weekendDays=[0],today=null){
 const [start,end]=monthRange(month);
 return isoDays(start,today&&today<end?today:end).filter(date=>{
  const override=schoolDays.find(x=>x.date===date);
  return override?override.is_working:!weekendDays.includes(new Date(date+'T00:00:00Z').getUTCDay());
 });
}
export function teacherAttendanceScore(teacher,date,assignments,entries,rule,aggregation='average'){
 const ids=assignments.filter(x=>x.profile_id===teacher).map(x=>x.class_id);
 if(!ids.length)return null;
 const records=ids.map(id=>entries.find(e=>e.class_id===id&&e.date===date));
 if(records.some(e=>!e||!e.strength_snapshot))return null;
 // A principal correction is evidence of a discrepancy; it does NOT silently change points.
 const percentages=records.map(e=>100*(e.teacher_reported_present??e.present)/e.strength_snapshot);
 const percentage=aggregation==='total'?100*records.reduce((n,e)=>n+(e.teacher_reported_present??e.present),0)/records.reduce((n,e)=>n+e.strength_snapshot,0):percentages.reduce((n,p)=>n+p,0)/percentages.length;
 return {raw_value:Math.round(percentage*10)/10,points:calculateScore(rule,percentage),status:'approved',source:'auto',date,profile_id:teacher,criterion_key:rule.criterion_key};
}
function displayDay(record,days,rule){
 if(rule.frequency==='daily')return record.date;
 // Weekly points belong to the month containing the canonical Monday; never double-count a cross-month week.
 if(rule.frequency==='weekly'&&record.date.slice(0,7)!==days[0]?.slice(0,7))return null;
 return days.find(d=>scoreDate(rule.frequency,d)===record.date)||null;
}
export function buildPaperSheet({teacher,month,days,rules,points,assignments,entries,aggregation='average',monthlyCap=null,remarks=[]}){
 const active=rules.filter(r=>r.active);
 const autoRule=active.find(r=>r.criterion_key==='attendance'&&r.entry_mode==='automatic');
 const auto=autoRule?days.map(date=>teacherAttendanceScore(teacher,date,assignments,entries,autoRule,aggregation)).filter(Boolean):[];
 const records=[...points.filter(p=>p.profile_id===teacher),...auto];
 const rows=days.map(date=>{
  const cells=rules.map(rule=>{
   const matching=records.filter(r=>r.criterion_key===rule.criterion_key&&displayDay(r,days,rule)===date);
   if(!rule.active&&!matching.length)return null;
   return matching.length?{points:matching.filter(x=>x.status==='approved').reduce((n,x)=>n+Number(x.points),0),pending:matching.some(x=>x.status==='pending'),records:matching}:null;
  });
  const dayTotal=cells.reduce((n,c)=>n+(c?.points||0),0);
  return {date,cells,dayTotal,remark:remarks.find(r=>r.date===date)?.text||''};
 });
 let running=0;for(const row of rows){running+=row.dayTotal;row.running=running;}
 return {teacher,month,days,rules,rows,total:monthlyCap===null||monthlyCap===undefined?running:Math.min(running,Number(monthlyCap)),uncappedTotal:running,records};
}
