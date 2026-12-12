-- Teachers may write their own daily Remarks until a principal visit. Preserve each
-- revision in teacher_point_remarks_audit. Principal may replace the observation.
drop policy remarks_write on public.teacher_point_remarks;
drop policy remarks_update on public.teacher_point_remarks;
create policy remarks_write on public.teacher_point_remarks for insert to authenticated
with check(updated_by=auth.uid() and (public.my_role()='principal' or (public.my_role()='teacher' and profile_id=auth.uid())));
create policy remarks_update on public.teacher_point_remarks for update to authenticated
using(public.my_role()='principal' or (public.my_role()='teacher' and profile_id=auth.uid()))
with check(updated_by=auth.uid() and (public.my_role()='principal' or (public.my_role()='teacher' and profile_id=auth.uid())));
create function public.guard_teacher_remark_visit() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtext('school-day:'||new.date::text));
 if public.my_role()='teacher' then
  if new.profile_id<>auth.uid() or new.date<>(now() at time zone 'Asia/Karachi')::date then raise exception 'Own remarks can only be edited today';end if;
  if exists(select 1 from public.teacher_visit_locks where profile_id=new.profile_id and date=new.date and locked)
    or exists(select 1 from public.class_visits v join public.class_incharges ci on ci.class_id=v.class_id where v.locked and v.date=new.date and ci.profile_id=new.profile_id)
  then raise exception 'Principal visit locked remarks';end if;
 end if;
 if exists(select 1 from public.day_finalization where date=new.date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 return new;
end $$;
create trigger remarks_visit_guard before insert or update on public.teacher_point_remarks
for each row execute function public.guard_teacher_remark_visit();
revoke all on function public.guard_teacher_remark_visit() from public,anon,authenticated;

-- Assembly-photo evidence can no longer be uploaded by a teacher after a visit.
alter policy evidence_upload on storage.objects with check(
 bucket_id='assembly-evidence' and public.my_role() in ('principal','teacher')
 and array_length(storage.foldername(name),1)=3
 and (storage.foldername(name))[1] ~ '^[0-9]+$'
 and (storage.foldername(name))[2] ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 and (storage.foldername(name))[2] <= (now() at time zone 'Asia/Karachi')::date::text
 and (public.my_role()='principal' or (storage.foldername(name))[2]=(now() at time zone 'Asia/Karachi')::date::text)
 and (storage.foldername(name))[3]=auth.uid()::text
 and (public.my_role()='principal' or (
  public.owns_class((storage.foldername(name))[1]::integer)
  and not exists(select 1 from public.class_visits v where v.class_id=(storage.foldername(name))[1]::integer and v.date=(storage.foldername(name))[2]::date and v.locked)
  and not exists(select 1 from public.teacher_visit_locks v where v.profile_id=auth.uid() and v.date=(storage.foldername(name))[2]::date and v.locked)
 ))
);

-- A visit blocks same-day teacher edits to the class roster; the principal remains
-- able to correct it. Roster is a persistent list rather than a per-day score.
drop policy roster_insert on public.student_roster;
drop policy roster_update on public.student_roster;
create policy roster_insert on public.student_roster for insert to authenticated with check(
 public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)
 and not exists(select 1 from public.class_visits v where v.class_id=student_roster.class_id and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)
 and not exists(select 1 from public.teacher_visit_locks v where v.profile_id=auth.uid() and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)));
create policy roster_update on public.student_roster for update to authenticated
using(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)
 and not exists(select 1 from public.class_visits v where v.class_id=student_roster.class_id and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)
 and not exists(select 1 from public.teacher_visit_locks v where v.profile_id=auth.uid() and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)))
with check(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)
 and not exists(select 1 from public.class_visits v where v.class_id=student_roster.class_id and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)
 and not exists(select 1 from public.teacher_visit_locks v where v.profile_id=auth.uid() and v.date=(now() at time zone 'Asia/Karachi')::date and v.locked)));
