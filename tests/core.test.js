import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {pct,totals,attendanceRow,loginEmail,displayDate} from '../src/core.js';
test('register totals count only submitted rows',()=>{const r=[{strength:22,entry:{present:20}},{strength:13,entry:{present:10}},{strength:55,entry:null}];assert.deepEqual(totals(r),{strength:90,countedStrength:35,present:30,absent:5,submitted:2});assert.equal(pct(30,35),85.7);});
test('latest strength effective on selected date',()=>{const c={id:1},s=[{class_id:1,effective_from:'2025-01-01',strength:22},{class_id:1,effective_from:'2026-01-01',strength:25}];assert.equal(attendanceRow(c,s,[]).strength,25);});
test('login normalizes without exposing a real email',()=>{assert.equal(loginEmail('0300-123 4567'),'03001234567@users.example.com');assert.throws(()=>loginEmail('bad@host.com'));});
test('paper date',()=>assert.equal(displayDate('2026-12-11'),'11.12.2026'));
