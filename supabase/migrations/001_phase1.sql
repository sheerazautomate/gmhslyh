-- Run in a fresh Supabase project's SQL editor. Do not expose service_role to the browser.
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 username text not null unique check (username ~ '^[a-z0-9_+]{3,40}$'),
 full_name text not null, designation text, phone text,
 role text not null check(role in ('principal','teacher','clerk')),
 active boolean not null default true
);
create table public.classes (
 id integer generated always as identity primary key, grade text not null, section text,
 label_ur text not null, label_en text not null, sort_order integer not null unique,
 seed_incharge_name text, seed_designation text, active boolean not null default true
);
create table public.class_incharges (
 class_id integer not null references public.classes(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 primary key(class_id,profile_id)
);
create index on public.class_incharges(profile_id);
create table public.class_strength (
 class_id integer not null references public.classes(id), strength integer not null check(strength>=0),
 effective_from date not null, primary key(class_id,effective_from)
);
create table public.settings (key text primary key,value jsonb not null);
create table public.daily_attendance (
 class_id integer not null references public.classes(id), date date not null,
 present integer not null check(present>=0), assembly_present integer check(assembly_present>=0),
 strength_snapshot integer not null check(strength_snapshot>=0),
 entered_by uuid not null references public.profiles(id), entered_at timestamptz not null default now(),
 source text not null check(source in ('teacher','principal_on_behalf')),
 locked_by_principal boolean not null default false, note text,
 teacher_reported_present integer, teacher_reported_assembly integer,
 verification text not null default 'not_checked' check(verification in ('not_checked','verified','corrected','na')),
 verified_by uuid references public.profiles(id), verified_at timestamptz,verification_note text,
 primary key(class_id,date), check(present<=strength_snapshot),
 check(assembly_present is null or assembly_present<=strength_snapshot)
);
create index on public.daily_attendance(date);
create table public.attendance_audit (
 id bigint generated always as identity primary key, class_id integer references public.classes(id),
 date date not null, old_value jsonb, new_value jsonb,
 action text not null, actor_id uuid references public.profiles(id), occurred_at timestamptz not null default now()
);
create table public.day_finalization (
 date date primary key, finalized_by uuid references public.profiles(id),
 finalized_at timestamptz, revision integer not null default 1,
 reopened_at timestamptz, reopened_by uuid references public.profiles(id)
);
create table public.school_days (date date primary key,is_working boolean not null,note text);
create table public.scoring_rules (
 criterion_key text primary key,label_ur text,label_en text,frequency text,
 input_type text,tiers jsonb,entered_by text,active boolean not null default true
);
create table public.teacher_points (
 id bigint generated always as identity primary key,profile_id uuid references public.profiles(id),
 date date not null,criterion_key text references public.scoring_rules(criterion_key),
 raw_value numeric,points numeric not null,status text not null default 'approved',
 note text,entered_by uuid references public.profiles(id),unique(profile_id,date,criterion_key)
);

-- Helper executes with table owner's privilege, avoiding recursive profile RLS.
create function public.my_role() returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() and active=true $$;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;
create function public.owns_class(cid integer) returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.class_incharges where class_id=cid and profile_id=auth.uid()) $$;
revoke all on function public.owns_class(integer) from public;
grant execute on function public.owns_class(integer) to authenticated;

alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_incharges enable row level security;
alter table public.class_strength enable row level security;
alter table public.settings enable row level security;
alter table public.daily_attendance enable row level security;
alter table public.attendance_audit enable row level security;
alter table public.day_finalization enable row level security;
alter table public.school_days enable row level security;
alter table public.scoring_rules enable row level security;
alter table public.teacher_points enable row level security;
create policy profiles_read on public.profiles for select to authenticated using(id=auth.uid() or public.my_role() in ('principal','clerk'));
create policy classes_read on public.classes for select to authenticated using(public.my_role() is not null);
create policy classes_write on public.classes for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy assignments_read on public.class_incharges for select to authenticated using(profile_id=auth.uid() or public.my_role() in ('principal','clerk'));
create policy assignments_write on public.class_incharges for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy strength_read on public.class_strength for select to authenticated using(public.my_role() in ('principal','clerk') or public.owns_class(class_id));
create policy strength_write on public.class_strength for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy settings_read on public.settings for select to authenticated using(public.my_role() is not null);
create policy settings_write on public.settings for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy attendance_read on public.daily_attendance for select to authenticated using(public.my_role() in ('principal','clerk') or public.owns_class(class_id));
-- No direct INSERT/UPDATE policy: all writes go through server-validated RPC.
create policy audit_read on public.attendance_audit for select to authenticated using(public.my_role()='principal');
create policy finalization_read on public.day_finalization for select to authenticated using(public.my_role() in ('principal','clerk'));
create policy days_read on public.school_days for select to authenticated using(public.my_role() is not null);
create policy days_write on public.school_days for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy rules_read on public.scoring_rules for select to authenticated using(public.my_role() is not null);
create policy rules_write on public.scoring_rules for all to authenticated using(public.my_role()='principal') with check(public.my_role()='principal');
create policy points_read on public.teacher_points for select to authenticated using(profile_id=auth.uid() or public.my_role()='principal');
-- Points write policies will be added with phase 3 approval workflow.

create function public.log_attendance() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.attendance_audit(class_id,date,old_value,new_value,action,actor_id)
 values(new.class_id,new.date,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new),
 case when tg_op='INSERT' then 'created' else 'updated' end,auth.uid());
 return new;
end $$;
create trigger attendance_history after insert or update on public.daily_attendance
for each row execute function public.log_attendance();

-- Last *server-accepted* write wins per class/date, audit preserves earlier writes.
-- The server, not the client, determines actor/source/strength/lock/cutoff.
create function public.save_attendance(payload jsonb) returns public.daily_attendance
language plpgsql security definer set search_path=public as $$
declare cid integer; d date; n integer; assembly integer; strength integer; actor_role text;
 existing public.daily_attendance; result public.daily_attendance; cutoff time; today_pk date;
begin
 actor_role:=public.my_role();
 if actor_role not in ('principal','teacher') then raise exception 'Not authorized to enter attendance'; end if;
 cid:=(payload->>'class_id')::integer;d:=(payload->>'date')::date;
 n:=(payload->>'present')::integer;
 assembly:=nullif(payload->>'assembly_present','')::integer;
 if cid is null or d is null or n is null then raise exception 'Class, date and present are required'; end if;
 if d > (now() at time zone 'Asia/Karachi')::date then raise exception 'Future dates are not allowed'; end if;
 if not exists(select 1 from public.classes where id=cid and active) then raise exception 'Class is inactive or unknown'; end if;
 if actor_role='teacher' and not public.owns_class(cid) then raise exception 'Not your class'; end if;
 today_pk:=(now() at time zone 'Asia/Karachi')::date;
 select coalesce((value #>> '{}')::time,'23:59'::time) into cutoff from public.settings where key='teacher_cutoff';
 cutoff:=coalesce(cutoff,'23:59'::time);
 if actor_role='teacher' and (d<>today_pk or (now() at time zone 'Asia/Karachi')::time > cutoff) then
  raise exception 'Teacher edit window closed';
 end if;
 -- Serialize edits and finalization for this date, including first inserts.
 perform pg_advisory_xact_lock(hashtext('school-day:'||d::text));
 if exists(select 1 from public.day_finalization where date=d and finalized_at is not null) then
  raise exception 'Day is finalized. Principal must reopen it first';
 end if;
 select * into existing from public.daily_attendance where class_id=cid and date=d for update;
 if actor_role='teacher' and existing.locked_by_principal then raise exception 'Locked by principal'; end if;
 if found then strength:=existing.strength_snapshot;
 else select s.strength into strength from public.class_strength s where s.class_id=cid and s.effective_from<=d order by s.effective_from desc limit 1;
 end if;
 if strength is null then raise exception 'Set class strength before entering attendance'; end if;
 if n<0 or n>strength or assembly<0 or assembly>strength then raise exception 'Attendance must be between 0 and class strength (%)',strength; end if;
 if actor_role='principal' then
  insert into public.daily_attendance(class_id,date,present,assembly_present,strength_snapshot,entered_by,source,locked_by_principal,note,verification)
  values(cid,d,n,assembly,strength,auth.uid(),'principal_on_behalf',true,left(payload->>'note',1000),'na')
  on conflict(class_id,date) do update set present=excluded.present,assembly_present=excluded.assembly_present,
   entered_by=auth.uid(),entered_at=now(),source='principal_on_behalf',locked_by_principal=true,
   note=excluded.note,verification='na'
  returning * into result;
 else
  insert into public.daily_attendance(class_id,date,present,assembly_present,strength_snapshot,entered_by,source,locked_by_principal,note)
  values(cid,d,n,assembly,strength,auth.uid(),'teacher',false,left(payload->>'note',1000))
  on conflict(class_id,date) do update set present=excluded.present,assembly_present=excluded.assembly_present,
   entered_by=auth.uid(),entered_at=now(),source='teacher',note=excluded.note
  returning * into result;
 end if;
 return result;
end $$;
revoke all on function public.save_attendance(jsonb) from public;
grant execute on function public.save_attendance(jsonb) to authenticated;

create function public.set_day_finalization(target_date date, finalize boolean) returns public.day_finalization
language plpgsql security definer set search_path=public as $$
declare result public.day_finalization; missing_count integer;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only'; end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if finalize then
  select count(*) into missing_count from public.classes c where c.active and
   (not exists(select 1 from public.class_strength s where s.class_id=c.id and s.effective_from<=target_date)
   or not exists(select 1 from public.daily_attendance a where a.class_id=c.id and a.date=target_date));
  if missing_count>0 then raise exception '% classes still missing attendance or strength',missing_count; end if;
  insert into public.day_finalization(date,finalized_by,finalized_at)
  values(target_date,auth.uid(),now())
  on conflict(date) do update set finalized_by=auth.uid(),finalized_at=now()
  where public.day_finalization.finalized_at is null
  returning * into result;
  if result.date is null then raise exception 'Already finalized'; end if;
 else
  update public.day_finalization set finalized_by=null,finalized_at=null,
   reopened_at=now(),reopened_by=auth.uid(),revision=revision+1
  where date=target_date and finalized_at is not null returning * into result;
  if result.date is null then raise exception 'Not finalized'; end if;
 end if;
 insert into public.attendance_audit(date,action,actor_id,old_value,new_value)
 values(target_date,case when finalize then 'finalized' else 'reopened' end,auth.uid(),null,to_jsonb(result));
 return result;
end $$;
revoke all on function public.set_day_finalization(date,boolean) from public;
grant execute on function public.set_day_finalization(date,boolean) to authenticated;

insert into public.settings(key,value) values
 ('school_name','"گورنمنٹ ماڈل ہائیرسیکنڈری سکول لیہ"'),('emis','"32230016"'),
 ('principal_title','"پرنسپل"'),('teacher_cutoff','"23:59"'),('low_attendance_threshold','50'),
 ('assembly_enabled','false'),('summary_block_period','"weekly"'),('summary_aggregation','"average"'),
 ('points_multiclass_aggregation','"average"'),('show_teacher_rank','false'),('principal_lock_enabled','true');

-- Seed teacher names as printable placeholders; assign actual profiles after creating accounts.
insert into public.classes(grade,section,label_ur,label_en,sort_order,seed_incharge_name,seed_designation) values
('ECE',null,'ECE','ECE',1,'Miss Robina Naz','Care Giver'),
('Kachi',null,'کچی','Kachi',2,'Miss Robina Naz',null),
('1',null,'اول','1st',3,'Ms. Samina Nazar','PST'),
('2',null,'دوم','2nd',4,'Ms. Samina Nazar','PST'),
('3',null,'سوم','3rd',5,'Mr. Akhtar Hussain','PST'),
('4',null,'چہارم','4th',6,'Mr. Akhtar Hussain','PST'),
('5',null,'پنجم','5th',7,'Muhammad Mudasir','PST'),
('6','A','ششم-A','6th-A',8,'Mr. M Irfan Gul','EST'),
('6','B','ششم-B','6th-B',9,'Mr. M Zafar Iqbal','EST'),
('6','C','ششم-C','6th-C',10,'Mr. Muhammad Asif','EST'),
('6','D','ششم-D','6th-D',11,'Mr. Sajjad Iqbal','EST'),
('7','A','ہفتم-A','7th-A',12,'Mr. Asad Abbas','PST'),
('7','B','ہفتم-B','7th-B',13,'Mr. Rafiq Ahmad Bhutta','EST'),
('7','C','ہفتم-C','7th-C',14,'Mr. Irshad Hussain','EST'),
('7','D','ہفتم-D','7th-D',15,'Mr. Hasnain','EST'),
('8','A','ہشتم-A','8th-A',16,'Ghulam Shabir',null),
('8','B','ہشتم-B','8th-B',17,'Mr. Mudassar Iqbal','EST'),
('8','C','ہشتم-C','8th-C',18,'Mr. Muhammad Ashraf','EST'),
('8','D','ہشتم-D','8th-D',19,'Mr. Jamshaid Hassan','EST'),
('9','A','نہم-A','9th-A',20,'Siraj Ahmad','SST'),
('9','B','نہم-B','9th-B',21,'Mr. Ghulam Abbas','SST'),
('9','C','نہم-C','9th-C',22,'Mr. M Tahir Khan','SST'),
('9','D','نہم-D','9th-D',23,'Mr. Atiq ul Zaman','SST'),
('9','E','نہم-E','9th-E',24,'Mr. Mumtaz Ahmad','SST'),
('9','G','نہم-G','9th-G',25,'Mr. Muhammad Ramzan','SST'),
('9','Tech','نہم-Tech','9th-Tech',26,'Muhammad Umar Ali',null),
('10','A','دہم-A','10th-A',27,'Mr. Ghulam Yasin','SST'),
('10','B','دہم-B','10th-B',28,'Mr. Wahid Bakhsh','SST'),
('10','C','دہم-C','10th-C',29,'Mr. Rehmat Ullah','SST'),
('10','D','دہم-D','10th-D',30,'Mr. Bashir Hussain','SST'),
('10','E','دہم-E','10th-E',31,'Mr. Abdul Sami Qamar','SST'),
('10','Tech','دہم-Tech','10th-Tech',32,'Mr. Ishtiaq Rasool','SST');
insert into public.class_strength(class_id,strength,effective_from)
select c.id,v.strength,'2020-01-01'::date from public.classes c join (values
 (1,22),(2,13),(3,18),(4,17),(5,7),(6,19),(7,21),(8,35),(9,15),(10,43),(11,33),
 (12,28),(13,42),(14,28),(15,48),(16,37),(17,30),(18,47),(19,47),(20,55),
 (22,42),(24,55),(25,60),(26,25),(27,46),(28,58),(29,55),(30,48),(31,58),(32,25)
) v(sort_order,strength) on v.sort_order=c.sort_order;
-- 9-B and 9-D intentionally have no invented strength. Set their real strength in Settings.

-- Principal can explicitly unlock a previously principal-entered row.
create function public.unlock_attendance(cid integer, target_date date) returns public.daily_attendance
language plpgsql security definer set search_path=public as $$
declare result public.daily_attendance;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only'; end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then
  raise exception 'Reopen day first';
 end if;
 update public.daily_attendance set locked_by_principal=false where class_id=cid and date=target_date and locked_by_principal
 returning * into result;
 if result.class_id is null then raise exception 'Nothing to unlock'; end if;
 return result;
end $$;
revoke all on function public.unlock_attendance(integer,date) from public;
grant execute on function public.unlock_attendance(integer,date) to authenticated;
