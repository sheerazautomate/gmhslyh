-- Review/verification is a principal visit observation too: lock the affected
-- teacher's remaining daily forms, not just the reviewed attendance/score item.
create function public.lock_teacher_visit_after_review() returns trigger language plpgsql security definer set search_path=public as $$
declare assigned uuid;
begin
 if public.my_role()='principal' and new.source='teacher' and new.reviewed_by=auth.uid()
  and new.reviewed_at is distinct from old.reviewed_at then
  perform public.set_teacher_visit_lock(new.profile_id,new.date,true);
 end if;
 return new;
end $$;
create trigger reviewed_point_locks_visit after update on public.teacher_points
for each row execute function public.lock_teacher_visit_after_review();
revoke all on function public.lock_teacher_visit_after_review() from public,anon,authenticated;

-- Existing principal attendance entries and principal verification both close the
-- day's other forms for the class's assigned teachers.
create or replace function public.lock_teacher_points_after_principal_attendance() returns trigger language plpgsql security definer set search_path=public as $$
declare assigned uuid;observed boolean:=false;
begin
 if public.my_role()='principal' then
  if new.source='principal_on_behalf' then observed:=true;
  elsif tg_op='UPDATE' then
   observed:=new.verified_by=auth.uid() and new.verification in ('verified','corrected')
    and new.verified_at is distinct from old.verified_at;
  end if;
  if observed then
   for assigned in select profile_id from public.class_incharges where class_id=new.class_id loop
    perform public.set_teacher_visit_lock(assigned,new.date,true);
   end loop;
  end if;
 end if;
 return new;
end $$;
