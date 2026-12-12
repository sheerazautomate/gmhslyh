// Preview only. The database computes the authoritative result on submission.
// Rules and parameters come from the principal's stored rubric, not constants here.
export function calculateScore(rule,raw){
 if(raw===''||raw===null||raw===undefined)throw Error('Enter a value');
 const x=Number(raw),params=rule.formula_config||{};
 if(!Number.isFinite(x)||x<0)throw Error('Enter a non-negative number');
 const required=(key)=>{const n=Number(params[key]);if(!Number.isFinite(n)||n<0)throw Error(`Invalid ${key} in the rubric`);return n;};
 let points;
 switch(rule.formula_type||'manual'){
  case 'manual':points=x;break;
  case 'scout':{
   if(!Number.isInteger(x)||x>required('required_students'))throw Error('Scout count outside the required range');
   points=x*required('points_per_student');break;
  }
  case 'leave':{
   if(!Number.isInteger(x))throw Error('Leave count must be a whole number');
   points=Math.max(0,required('starting_points')-x*required('deduction_per_leave'));break;
  }
  case 'per_student':{
   if(!Number.isInteger(x))throw Error('Student count must be a whole number');
   points=x*required('points_per_student');break;
  }
  case 'tiers':{
   if(!Array.isArray(rule.tiers)||!rule.tiers.length)throw Error('Tier definitions missing');
   const tier=rule.tiers.filter(t=>x>=Number(t.min)).sort((a,b)=>Number(b.min)-Number(a.min))[0];
   if(!tier)throw Error('No matching tier');
   points=Number(tier.points);break;
  }
  default:throw Error('Unsupported scoring formula');
 }
 if(!Number.isFinite(points)||points<0)throw Error('Invalid points');
 if(rule.max_points!==null&&rule.max_points!==undefined&&points>Number(rule.max_points))throw Error('Above maximum points');
 return points;
}
