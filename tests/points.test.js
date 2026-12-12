import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {scoreDate,scoreForPeriod,pointsSheet} from '../src/points.js';
test('weekly and monthly points share one canonical date within period',()=>{
 assert.equal(scoreDate('weekly','2026-12-11'),'2026-12-07');
 assert.equal(scoreDate('weekly','2026-12-13'),'2026-12-07');
 assert.equal(scoreDate('monthly','2026-12-31'),'2026-12-01');
 assert.equal(scoreDate('daily','2026-12-11'),'2026-12-11');
 assert.equal(scoreForPeriod([{profile_id:'t',criterion_key:'photo',date:'2026-12-07',points:3}],'t',{criterion_key:'photo',frequency:'weekly'},'2026-12-12').points,3);
});

test('points sheet covers subject teachers without a class and excludes unapproved scores',()=>{
 const staff=[{id:'p',role:'principal',full_name:'Principal'},{id:'a',role:'teacher',full_name:'Class teacher'},{id:'b',role:'teacher',full_name:'Subject teacher'}];
 const scores=[{profile_id:'a',criterion_key:'attendance',points:2,status:'approved'},{profile_id:'a',criterion_key:'attendance',points:5,status:'pending'},{profile_id:'b',criterion_key:'attendance',points:3,status:'rejected'}];
 assert.deepEqual(pointsSheet(staff,[{criterion_key:'attendance'}],scores),[{name:'Class teacher',criteria:[2],total:2,pending:1},{name:'Subject teacher',criteria:[0],total:0,pending:0}]);
});
