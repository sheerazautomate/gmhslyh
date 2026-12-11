// Deploy with: supabase functions deploy manage-user
// Supabase manages SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as function secrets.
import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status,headers:{'Content-Type':'application/json'}});
  if (req.method !== 'POST') return json({error:'POST required'},405);
  const url=Deno.env.get('SUPABASE_URL')!;
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth=req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({error:'Unauthorized'},401);
  const admin=createClient(url,key);
  const {data:{user},error:authError}=await admin.auth.getUser(auth.slice(7));
  if (authError || !user) return json({error:'Unauthorized'},401);
  const {data:caller}=await admin.from('profiles').select('role,active').eq('id',user.id).single();
  if (!caller?.active || caller.role!=='principal') return json({error:'Principal only'},403);
  try {
    const body=await req.json();
    if (body.action==='create') {
      const username=String(body.username||'').trim().toLowerCase().replace(/[\s()-]/g,'');
      if (!/^[a-z0-9_+]{3,40}$/.test(username)) throw Error('Invalid username');
      if (!['teacher','principal','clerk'].includes(body.role)) throw Error('Invalid role');
      if (!body.full_name?.trim() || String(body.password||'').length<6) throw Error('Name and password (at least 6 characters) required');
      const {data,error}=await admin.auth.admin.createUser({email:`${username}@users.example.com`,password:body.password,email_confirm:true});
      if(error) throw error;
      const {error:profileError}=await admin.from('profiles').insert({id:data.user.id,username,full_name:body.full_name.trim(),designation:body.designation||null,phone:body.phone||null,role:body.role});
      if(profileError) {await admin.auth.admin.deleteUser(data.user.id);throw profileError;}
      return json({id:data.user.id});
    }
    if(body.action==='reset') {
      if (String(body.password||'').length<6) throw Error('Password must be at least 6 characters');
      const {data:target}=await admin.from('profiles').select('id').eq('id',body.id).single();
      if(!target) throw Error('User not found');
      const {error}=await admin.auth.admin.updateUserById(target.id,{password:body.password});
      if(error) throw error;
      return json({ok:true});
    }
    throw Error('Unknown action');
  } catch(e) {return json({error:e instanceof Error?e.message:String(e)},400);}
});
