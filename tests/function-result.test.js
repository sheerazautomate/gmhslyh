import {test} from 'node:test';import {strict as assert} from 'node:assert';
import {functionResult} from '../src/function-result.js';
test('account function error shows server reason rather than generic FunctionsHttpError',async()=>{
 const error={message:'Edge Function returned a non-2xx status code',context:new Response(JSON.stringify({error:'Username already exists'}),{status:400})};
 await assert.rejects(()=>functionResult({data:null,error}),/Username already exists/);
});
test('network error retains a safe fallback',async()=>{
 await assert.rejects(()=>functionResult({data:null,error:{message:'Network request failed'}}),/Network request failed/);
});
