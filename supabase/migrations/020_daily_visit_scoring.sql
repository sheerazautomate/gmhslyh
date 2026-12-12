-- Principal-confirmed change: collect and award every ordinary criterion each working day.
-- Extra duty remains independently countable per duty, on its actual day.
-- No historic score row is rewritten. The principal can restore earlier frequencies in Settings.
update public.scoring_rules set frequency='daily',entry_mode='teacher_submit'
where active and frequency in ('weekly','monthly','per_update') and entry_mode<>'automatic';
update public.scoring_rules set entry_mode='teacher_submit' where active and frequency='daily' and entry_mode='principal_enter';

-- A visit can be recorded for any teaching staff, including a subject teacher with no class.
create table public.teacher_visit_locks (
 profile_id uuid not null references public.profiles(id),date date not null,
 locked boolean not null default true,visited_by uuid not null references public.profiles(id),
 visited_at timestamptz not null default now(),primary key(profile_id,date)
);
alter table public.teacher_visit_locks enable row level security;
create policy teacher_visit_read on public.teacher_visit_locks for select to authenticated using(public.my_role()='principal' or profile_id=auth.uid());
create table public.teacher_visit_audit (
 id bigint generated always as identity primary key,profile_id uuid not null,date date not null,
 locked boolean not null,actor_id uuid not null,recorded_at timestamptz not null default now()
);
alter table public.teacher_visit_audit enable row level security;
create policy teacher_visit_audit_read on public.teacher_visit_audit for select to authenticated using(public.my_role()='principal' or profile_id=auth.uid());
create function public.set_teacher_visit_lock(target_profile uuid,target_date date,should_lock boolean)
returns public.teacher_visit_locks language plpgsql security definer set search_path=public as $$
declare result public.teacher_visit_locks;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only';end if;
 if target_profile is null or target_date is null or should_lock is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid visit';end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teacher required';end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 insert into public.teacher_visit_locks(profile_id,date,locked,visited_by)
 values(target_profile,target_date,should_lock,auth.uid())
 on conflict(profile_id,date) do update set locked=excluded.locked,visited_by=auth.uid(),visited_at=now()
 returning * into result;
 insert into public.teacher_visit_audit(profile_id,date,locked,actor_id) values(target_profile,target_date,should_lock,auth.uid());
 return result;
end $$;
revoke all on function public.set_teacher_visit_lock(uuid,date,boolean) from public,anon;
grant execute on function public.set_teacher_visit_lock(uuid,date,boolean) to authenticated;

