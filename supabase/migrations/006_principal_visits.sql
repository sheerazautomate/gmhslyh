-- Explicit principal visit lock, including when the teacher has not yet submitted.
create table public.class_visits (
 class_id integer not null references public.classes(id),
 date date not null,
 locked boolean not null default true,
 visited_by uuid not null references public.profiles(id),
 visited_at timestamptz not null default now(),
 primary key(class_id,date)
);
alter table public.class_visits enable row level security;
create policy visits_read on public.class_visits for select to authenticated using(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)));
create function public.guard_visit_lock() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if public.my_role()='teacher' and exists(select 1 from public.class_visits where class_id=new.class_id and date=new.date and locked) then
  raise exception 'Principal visit locked this class. Ask the principal to unlock';
 end if;
 return new;
end $$;
create trigger visit_prevents_teacher_edit before insert or update on public.daily_attendance for each row execute function public.guard_visit_lock();
create function public.set_visit_lock(cid integer,target_date date,should_lock boolean)
returns public.class_visits language plpgsql security definer set search_path=public as $$
declare row public.class_visits;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only';end if;
 if cid is null or target_date is null or should_lock is null then raise exception 'Class, date and lock required';end if;
 if target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Future visits not allowed';end if;
 if not exists(select 1 from public.classes where id=cid and active) then raise exception 'Unknown class';end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 insert into public.class_visits(class_id,date,locked,visited_by) values(cid,target_date,should_lock,auth.uid())
 on conflict(class_id,date) do update set locked=excluded.locked,visited_by=auth.uid(),visited_at=now()
 returning * into row;
 insert into public.attendance_audit(class_id,date,action,actor_id,new_value)
 values(cid,target_date,case when should_lock then 'visit_locked' else 'visit_unlocked' end,auth.uid(),to_jsonb(row));
 return row;
end $$;
revoke all on function public.set_visit_lock(integer,date,boolean) from public,anon;
grant execute on function public.set_visit_lock(integer,date,boolean) to authenticated;
revoke all on function public.guard_visit_lock() from public,anon,authenticated;
