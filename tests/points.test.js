import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {scoreDate,scoreForPeriod} from '../src/points.js';
test('weekly and monthly points share one canonical date within period',()=>{
 assert.equal(scoreDate('weekly','2026-12-11'),'2026-12-07');
 assert.equal(scoreDate('weekly','2026-12-13'),'2026-12-07');
 assert.equal(scoreDate('monthly','2026-12-31'),'2026-12-01');
 assert.equal(scoreDate('daily','2026-12-11'),'2026-12-11');
 assert.equal(scoreForPeriod([{profile_id:'t',criterion_key:'photo',date:'2026-12-07',points:3}],'t',{criterion_key:'photo',frequency:'weekly'},'2026-12-12').points,3);
});
