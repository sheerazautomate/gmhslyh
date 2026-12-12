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
test('daily leave observation floors at zero for 2 or more leaves',()=>{
 for(const [count,points] of [[0,2],[1,1],[2,0],[3,0],[10,0]])assert.equal(calculateScore(leave,count),points);
 assert.throws(()=>calculateScore(leave,-1));
 assert.throws(()=>calculateScore(leave,0.5));
});
test('uncapped per-student rule and configurable tiers',()=>{
 const enrollment={formula_type:'per_student',formula_config:{points_per_student:3},max_points:null};
 assert.equal(calculateScore(enrollment,100),300);
 assert.equal(calculateScore({formula_type:'tiers',tiers:[{min:0,points:0},{min:2,points:5}],max_points:5},3),5);
});

test('paper thresholds use highest match, with zero below the first threshold',()=>{
 const attendance={formula_type:'tiers',input_type:'percent',tiers:[{min:80,points:1},{min:90,points:2}],max_points:2};
 for(const [input,points] of [[79,0],[80,1],[89,1],[90,2],[100,2]])assert.equal(calculateScore(attendance,input),points);
 assert.throws(()=>calculateScore(attendance,101));
 const uniform={...attendance,tiers:[{min:70,points:1},{min:80,points:2},{min:90,points:3}],max_points:3};
 assert.equal(calculateScore(uniform,70),1);assert.equal(calculateScore(uniform,90),3);
 const donation={formula_type:'tiers',input_type:'amount',tiers:[{min:1000,points:1},{min:5000,points:5},{min:10000,points:10}],max_points:10};
 assert.equal(calculateScore(donation,999),0);assert.equal(calculateScore(donation,10000),10);
});
test('enrollment matches tier by number of students then multiplies, with no cap',()=>{
 const rule={formula_type:'tiers',input_type:'count',tiers:[{min:1,points:1},{min:6,points:2},{min:11,points:3}],formula_config:{multiply_by_input:true},max_points:null};
 for(const [input,points] of [[0,0],[5,5],[6,12],[10,20],[11,33],[100,300]])assert.equal(calculateScore(rule,input),points);
 assert.throws(()=>calculateScore(rule,3.5));
});
