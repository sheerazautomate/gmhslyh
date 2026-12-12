import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {calculateScore} from '../src/scoring.js';
const scout={formula_type:'scout',formula_config:{points_per_student:2,required_students:5},max_points:10};
const leave={formula_type:'leave',formula_config:{starting_points:2,deduction_per_leave:1},max_points:2};
test('scout scores 2 per student, at most 5 students',()=>{
 for(let count=0;count<=5;count++)assert.equal(calculateScore(scout,count),count*2);
 assert.throws(()=>calculateScore(scout,6));
 assert.throws(()=>calculateScore(scout,1.5));
});
test('monthly leave floors at zero for 2 or more leaves',()=>{
 for(const [count,points] of [[0,2],[1,1],[2,0],[3,0],[10,0]])assert.equal(calculateScore(leave,count),points);
 assert.throws(()=>calculateScore(leave,-1));
 assert.throws(()=>calculateScore(leave,0.5));
});
test('uncapped per-student rule and configurable tiers',()=>{
 const enrollment={formula_type:'per_student',formula_config:{points_per_student:3},max_points:null};
 assert.equal(calculateScore(enrollment,100),300);
 assert.equal(calculateScore({formula_type:'tiers',tiers:[{min:0,points:0},{min:2,points:5}],max_points:5},3),5);
});
