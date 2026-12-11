export const karachiDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const displayDate = iso => iso ? iso.split('-').reverse().join('.') : '—';
export const pct = (part, total) => total > 0 ? Math.round(part / total * 1000) / 10 : 0;
export const totals = rows => rows.reduce((a,r) => {
  if (Number.isFinite(r.strength)) a.strength += r.strength;
  if (r.entry && Number.isFinite(r.strength)) { a.countedStrength += r.strength; a.present += r.entry.present; a.absent += r.strength-r.entry.present; a.submitted++; }
  return a;
}, {strength:0,countedStrength:0,present:0,absent:0,submitted:0});
export const attendanceRow = (c, strengths, entries) => {
  const strength = strengths.filter(s=>s.class_id===c.id).sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0]?.strength ?? null;
  return {...c,strength,entry:entries.find(e=>e.class_id===c.id) || null};
};
export const safe = value => String(value ?? '').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
export function loginEmail(username) {
  const key = username.trim().toLowerCase().replace(/[\s()-]/g,'');
  if (!/^[a-z0-9_+]{3,40}$/.test(key)) throw new Error('Use a username or phone number (3–40 letters/digits).');
  return `${key}@users.example.com`;
}
export const isPrincipal = profile => profile?.role === 'principal';
