import {test} from 'node:test';import {strict as assert} from 'node:assert';
import {buildFullData} from '../src/full-report.js';
import {isoDays} from '../src/summary.js';
test('official corrected count drives school and class averages, missing days are explicit',()=>{const c=[{id:1,label_ur:'اول',seed_incharge_name:'A'}],r=buildFullData({classes:c,assignments:[{class_id:1,profile_id:"u"}],profiles:[{id:"u",full_name:"A",role:"teacher"}],entries:[{class_id:1,date:'2026-12-01',present:8,teacher_reported_present:9,strength_snapshot:10,verification:'corrected',source:'teacher'}],strengths:[{class_id:1,effective_from:'2020-01-01',strength:10}],days:['2026-12-01','2026-12-02'],start:'2026-12-01',end:'2026-12-02',school:'S',emis:'1',generatedBy:'P'});assert.equal(r.average,80);assert.equal(r.classRows[0].percent,80);assert.equal(r.missing.length,1);assert.equal(r.gaps[0].averageGap,10);});

test('custom full-report periods can span more than one year',()=>{
 assert.equal(isoDays('2025-01-01','2026-12-31').length,730);
 assert.throws(()=>isoDays('2026-02-30','2026-03-01'),/valid start/);
});
