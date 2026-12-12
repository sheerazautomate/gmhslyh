// Deploy with: supabase functions deploy manage-user --no-verify-jwt
// The function verifies the bearer token with Auth and checks the active principal profile.
// Gateway JWT verification is disabled so unauthenticated browser OPTIONS preflights work.
import { createClient } from 'npm:@supabase/supabase-js@2';

const allowedOrigins = new Set([
  'https://sheerazautomate.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  };
  if (origin && allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (origin && !allowedOrigins.has(origin)) return json({ error: 'Origin not allowed' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: 'Sign in as principal first' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ error: 'Account service is not configured' }, 503);

  try {
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(auth.slice(7));
    if (authError || !user) return json({ error: 'Sign in again and retry' }, 401);
    const { data: caller, error: callerError } = await admin.from('profiles')
      .select('role,active').eq('id', user.id).single();
    if (callerError || !caller?.active || caller.role !== 'principal')
      return json({ error: 'Only an active principal can manage accounts' }, 403);

    const body = await req.json();
    if (body.action === 'create') {
      const username = String(body.username || '').trim().toLowerCase().replace(/[\s()-]/g, '');
      if (!/^[a-z0-9_+]{3,40}$/.test(username)) throw Error('Username must be 3–40 English letters, digits, underscores or + signs');
      if (!['teacher', 'principal', 'clerk'].includes(body.role)) throw Error('Invalid role');
      const fullName = String(body.full_name || '').trim();
      if (!fullName || String(body.password || '').length < 6)
        throw Error('Name and password (at least 6 characters) required');
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@users.example.com`, password: body.password, email_confirm: true,
      });
      if (error) throw error;
      const { error: profileError } = await admin.from('profiles').insert({
        id: data.user.id, username, full_name: fullName,
        designation: String(body.designation || '').trim() || null,
        phone: String(body.phone || '').trim() || null, role: body.role,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(data.user.id);
        throw profileError;
      }
      return json({ id: data.user.id });
    }
    if (body.action === 'reset') {
      if (String(body.password || '').length < 6) throw Error('Password must be at least 6 characters');
      const { data: target } = await admin.from('profiles').select('id').eq('id', body.id).single();
      if (!target) throw Error('User not found');
      const { error } = await admin.auth.admin.updateUserById(target.id, { password: body.password });
      if (error) throw error;
      return json({ ok: true });
    }
    throw Error('Unknown action');
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Account operation failed' }, 400);
  }
});
