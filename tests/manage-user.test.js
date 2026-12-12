import {test} from 'node:test';import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';import vm from 'node:vm';
import {transform} from 'esbuild';
const source=readFileSync(new URL('../supabase/functions/manage-user/index.ts',import.meta.url),'utf8');
const {code}=await transform(source,{loader:'ts',format:'esm'});
let handler;
vm.runInNewContext(code.replace(/^import .*;\s*$/m,''),{
 Deno:{serve:callback=>{handler=callback;}},
 createClient:()=>{throw Error('Auth must not be reached for preflight');},
 Response,Request,Set,
});
test('account-management browser preflight succeeds without login and permits only the school origin',async()=>{
 const origin='https://sheerazautomate.github.io';
 const preflight=await handler(new Request('https://example.invalid/manage-user',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST'}}));
 assert.equal(preflight.status,204);
 assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
 assert.match(preflight.headers.get('access-control-allow-headers'),/authorization/);
 const denied=await handler(new Request('https://example.invalid/manage-user',{method:'OPTIONS',headers:{Origin:'https://other.invalid'}}));
 assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);
});
test('account creation cannot proceed without a bearer token',async()=>{
 const response=await handler(new Request('https://example.invalid/manage-user',{method:'POST',headers:{Origin:'https://sheerazautomate.github.io'}}));
 assert.equal(response.status,401);assert.match((await response.json()).error,/Sign in/);
});
