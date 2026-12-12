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
