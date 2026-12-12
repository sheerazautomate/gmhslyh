-- A principal's daily Remark is a visit observation and locks the remaining
-- teacher forms for that day. Audit logging from migration 012 retains old text.
create or replace function public.guard_teacher_remark_visit() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtext('school-day:'||new.date::text));
 if public.my_role()='teacher' then
  if new.profile_id<>auth.uid() or new.date<>(now() at time zone 'Asia/Karachi')::date then raise exception 'Own remarks can only be edited today';end if;
  if exists(select 1 from public.teacher_visit_locks where profile_id=new.profile_id and date=new.date and locked)
    or exists(select 1 from public.class_visits v join public.class_incharges ci on ci.class_id=v.class_id where v.locked and v.date=new.date and ci.profile_id=new.profile_id)
  then raise exception 'Principal visit locked remarks';end if;
 end if;
 if exists(select 1 from public.day_finalization where date=new.date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 if public.my_role()='principal' then perform public.set_teacher_visit_lock(new.profile_id,new.date,true);end if;
 return new;
end $$;

-- Principal assembly evidence is another visit observation. Each photo remains
-- a separate immutable object; this locks that class/date for teacher edits.
create function public.lock_class_after_principal_evidence() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.bucket_id='assembly-evidence' and public.my_role()='principal' then
  perform public.set_visit_lock((storage.foldername(new.name))[1]::integer,(storage.foldername(new.name))[2]::date,true);
 end if;
 return new;
end $$;
create trigger principal_evidence_locks_visit after insert on storage.objects for each row execute function public.lock_class_after_principal_evidence();
revoke all on function public.lock_class_after_principal_evidence() from public,anon,authenticated;

-- The roster is a persistent class list (not daily points), but earlier teacher
-- values are still retained when the principal corrects them during a visit.
create table public.student_roster_audit (
 id bigint generated always as identity primary key,roster_id bigint not null,
 old_value jsonb,new_value jsonb,actor_id uuid,occurred_at timestamptz not null default now()
);
alter table public.student_roster_audit enable row level security;
create policy roster_audit_read on public.student_roster_audit for select to authenticated using(public.my_role()='principal' or exists(select 1 from public.student_roster r where r.id=roster_id and public.owns_class(r.class_id)));
create function public.log_roster_visit() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.student_roster_audit(roster_id,old_value,new_value,actor_id)
 values(new.id,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new),auth.uid());
 return new;
end $$;
create trigger roster_visit_audit after insert or update on public.student_roster for each row execute function public.log_roster_visit();
revoke all on function public.log_roster_visit() from public,anon,authenticated;
