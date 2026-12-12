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
// School sheets include every teaching profile, regardless of class assignments.
// Rejected and pending items never contribute to approved totals.
export function pointsSheet(profiles,criteria,records){
 const teachers=profiles.filter(p=>p.role==='teacher');
 return teachers.map(p=>{
  const mine=records.filter(x=>x.profile_id===p.id);
  return {
   name:p.full_name,
   criteria:criteria.map(r=>mine.filter(x=>x.criterion_key===r.criterion_key&&x.status==='approved').reduce((n,x)=>n+Number(x.points),0)),
   total:mine.filter(x=>x.status==='approved').reduce((n,x)=>n+Number(x.points),0),
   pending:mine.filter(x=>x.status==='pending').length
  };
 });
}
