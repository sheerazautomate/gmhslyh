// A weekly/monthly score belongs to one canonical period date, never to an arbitrary day.
export function scoreDate(frequency, selected){
 if(frequency==='monthly')return selected.slice(0,7)+'-01';
 if(frequency==='weekly'){
  const d=new Date(selected+'T00:00:00Z');
  if(Number.isNaN(d.valueOf()))throw Error('Invalid date');
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
 }
 return selected;
}
export function scoreForPeriod(points,profile,rule,selected){return points.find(p=>p.profile_id===profile&&p.criterion_key===rule.criterion_key&&p.date===scoreDate(rule.frequency,selected));}
export function approvedTotal(records,monthlyCap=null){
 const byMonth=new Map();
 for(const item of records.filter(x=>x.status==='approved')){
  const month=item.date.slice(0,7);
  byMonth.set(month,(byMonth.get(month)||0)+Number(item.points));
 }
 if(monthlyCap===null||monthlyCap===undefined)return [...byMonth.values()].reduce((n,v)=>n+v,0);
 const cap=Number(monthlyCap);
 if(!Number.isFinite(cap)||cap<0)throw Error('Invalid monthly points cap');
 return [...byMonth.values()].reduce((n,v)=>n+Math.min(v,cap),0);
}
// School sheets include every teaching profile, regardless of class assignments.
// Rejected and pending items never contribute to approved totals.
export function pointsSheet(profiles,criteria,records,monthlyCap=null){
 const teachers=profiles.filter(p=>p.role==='teacher');
 return teachers.map(p=>{
  const mine=records.filter(x=>x.profile_id===p.id);
  return {
   name:p.full_name,
   criteria:criteria.map(r=>mine.filter(x=>x.criterion_key===r.criterion_key&&x.status==='approved').reduce((n,x)=>n+Number(x.points),0)),
   total:approvedTotal(mine,monthlyCap),
   pending:mine.filter(x=>x.status==='pending').length
  };
 });
}
