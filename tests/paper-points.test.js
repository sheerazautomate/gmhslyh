import {test} from 'node:test';import {strict as assert} from 'node:assert';
import {workingDates,teacherAttendanceScore,buildPaperSheet} from '../src/paper-points.js';
test('calendar rows skip weekends and holidays but use explicit working overrides',()=>{
 const days=workingDates('2026-12',[{date:'2026-12-01',is_working:false},{date:'2026-12-06',is_working:true}],[0],'2026-12-07');
 assert.deepEqual(days,['2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06','2026-12-07']);
});
test('teacher multi-class average is configurable and corrected attendance does not alter automatic points',()=>{
 const rule={criterion_key:'attendance',formula_type:'tiers',input_type:'percent',tiers:[{min:80,points:1},{min:90,points:2}],max_points:2};
 const as=[{profile_id:'t',class_id:1},{profile_id:'t',class_id:2}];
 const es=[{class_id:1,date:'2026-12-07',present:4,teacher_reported_present:9,strength_snapshot:10},{class_id:2,date:'2026-12-07',present:1,strength_snapshot:2}];
 assert.equal(teacherAttendanceScore('t','2026-12-07',as,es,rule,'average').points,0);
 assert.equal(teacherAttendanceScore('t','2026-12-07',as,es,rule,'total').points,1);
 assert.equal(teacherAttendanceScore('t','2026-12-08',as,es,rule),null);
});
test('weekly and monthly entries display once, on their first working day',()=>{
 const rules=[{criterion_key:'lesson_plan',frequency:'weekly',active:true},{criterion_key:'leave',frequency:'monthly',active:true}];
 const sheet=buildPaperSheet({teacher:'t',month:'2026-12',days:['2026-12-02','2026-12-07'],rules,points:[{profile_id:'t',date:'2026-12-01',criterion_key:'leave',points:2,status:'approved'},{profile_id:'t',date:'2026-12-07',criterion_key:'lesson_plan',points:1,status:'approved'},{profile_id:'t',date:'2026-11-30',criterion_key:'lesson_plan',points:1,status:'approved'}],assignments:[],entries:[]});
 assert.deepEqual(sheet.rows[0].cells.map(x=>x?.points),[undefined,2]);
 assert.deepEqual(sheet.rows[1].cells.map(x=>x?.points),[1,undefined]);
 assert.equal(sheet.total,3);
});
test('daily observations occupy separate dates and add into teacher monthly total',()=>{
 const rules=[{criterion_key:'leave',frequency:'daily',active:true},{criterion_key:'monthly_donation',frequency:'daily',active:true}];
 const points=[
  {profile_id:'t',date:'2026-12-07',criterion_key:'leave',points:2,status:'approved'},
  {profile_id:'t',date:'2026-12-08',criterion_key:'leave',points:1,status:'approved'},
  {profile_id:'t',date:'2026-12-07',criterion_key:'monthly_donation',points:5,status:'approved'},
  {profile_id:'t',date:'2026-12-08',criterion_key:'monthly_donation',points:10,status:'pending'}
 ];
 const sheet=buildPaperSheet({teacher:'t',month:'2026-12',days:['2026-12-07','2026-12-08'],rules,points,assignments:[],entries:[]});
 assert.deepEqual(sheet.rows.map(r=>r.dayTotal),[7,1]);assert.equal(sheet.total,8);
});
