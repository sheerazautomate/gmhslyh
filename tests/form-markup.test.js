import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
test('scoring forms keep class and data-profile as separate HTML attributes',()=>{
 for(const name of ['pointForm','dutyForm','updateForm']){
  assert.match(source,new RegExp('<form class="'+name+'" data-profile='));
  assert.doesNotMatch(source,new RegExp('<form class="'+name+' data-profile='));
 }
});
