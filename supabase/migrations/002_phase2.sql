-- Phase 2: principal-only verification, with teacher's original figures retained.
-- Run after 001_phase1.sql. This migration adds no client-side privileges.
create function public.verify_attendance(cid integer,target_date date,decision text,
 counted_present integer default null,counted_assembly integer default null,reason text default null)
returns public.daily_attendance language plpgsql security definer set search_path=public as $$
declare row_before public.daily_attendance;result public.daily_attendance;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only'; end if;
 if decision not in ('verified','corrected') then raise exception 'Invalid verification decision'; end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then
  raise exception 'Reopen day before changing verification';
 end if;
 select * into row_before from public.daily_attendance where class_id=cid and date=target_date for update;
 if not found then raise exception 'No attendance to verify'; end if;
 if row_before.source<>'teacher' then raise exception 'On-behalf entries are not verification results'; end if;
 if decision='corrected' then
  if counted_present is null or counted_present<0 or counted_present>row_before.strength_snapshot then
   raise exception 'Count must be within the recorded class strength';
  end if;
  if counted_assembly is not null and (counted_assembly<0 or counted_assembly>row_before.strength_snapshot) then
   raise exception 'Assembly count must be within class strength';
  end if;
  update public.daily_attendance set
   teacher_reported_present=coalesce(teacher_reported_present,row_before.present),
   teacher_reported_assembly=coalesce(teacher_reported_assembly,row_before.assembly_present),
   present=counted_present,assembly_present=coalesce(counted_assembly,row_before.assembly_present),
   verification='corrected',verified_by=auth.uid(),verified_at=now(),
   verification_note=left(reason,1000),locked_by_principal=true
  where class_id=cid and date=target_date returning * into result;
 else
  -- Do not silently overwrite an earlier correction with a 'verified' decision.
  if row_before.verification='corrected' then raise exception 'Cannot mark a corrected entry verified'; end if;
  update public.daily_attendance set verification='verified',verified_by=auth.uid(),
   verified_at=now(),verification_note=left(reason,1000),locked_by_principal=true
  where class_id=cid and date=target_date returning * into result;
 end if;
 return result;
end $$;
revoke all on function public.verify_attendance(integer,date,text,integer,integer,text) from public;
grant execute on function public.verify_attendance(integer,date,text,integer,integer,text) to authenticated;

-- Principal may explicitly unlock any entry; a later teacher edit starts a new check cycle.
create or replace function public.unlock_attendance(cid integer, target_date date) returns public.daily_attendance
language plpgsql security definer set search_path=public as $$
declare result public.daily_attendance;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only'; end if;
 perform pg_advisory_xact_lock(hashtext('school-day:'||target_date::text));
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then
  raise exception 'Reopen day first';
 end if;
 update public.daily_attendance set locked_by_principal=false
 where class_id=cid and date=target_date and locked_by_principal
 returning * into result;
 if result.class_id is null then raise exception 'Nothing to unlock'; end if;
 return result;
end $$;

-- Prevent reporting the same calendar day as both a holiday and a finalized working day.
create function public.guard_school_day() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if not new.is_working and exists(select 1 from public.day_finalization
  where date=new.date and finalized_at is not null) then
  raise exception 'Reopen the finalized day before marking it a holiday';
 end if;
 return new;
end $$;
create trigger school_day_guard before insert or update on public.school_days
for each row execute function public.guard_school_day();

insert into public.settings(key,value) values
 ('weekend_days','[0]'), -- Pakistan school default Sunday; change in settings as needed.
 ('summary_block_period','"weekly"'),
 ('summary_aggregation','"average"')
on conflict (key) do nothing;

-- Preserve effective-dated enrollment history: append only; old rows cannot be edited/deleted.
drop policy strength_write on public.class_strength;
create policy strength_insert on public.class_strength for insert to authenticated
with check(public.my_role()='principal');

-- A teacher edit after an explicit principal unlock invalidates the prior check, while
-- preserving the former verified/corrected values in the immutable audit trail.
create function public.reset_verification_on_teacher_edit() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if public.my_role()='teacher' and new.source='teacher' and new.entered_by=auth.uid() then
  new.verification:='not_checked';new.verified_by:=null;new.verified_at:=null;
  new.verification_note:=null;new.teacher_reported_present:=null;
  new.teacher_reported_assembly:=null;
 end if;
 return new;
end $$;
create trigger teacher_edit_resets_check before update on public.daily_attendance
for each row execute function public.reset_verification_on_teacher_edit();
