-- Phase 3: configurable teacher-scored points; principal review and blank-item entry.
-- All teacher profiles participate, including subject teachers with no class assignment.
-- No default scoring rubric is invented. Principal must add criteria and maxima first.
alter table public.scoring_rules add column if not exists max_points numeric;
alter table public.teacher_points add column if not exists source text not null default 'teacher';
alter table public.teacher_points add column if not exists reviewed_by uuid references public.profiles(id);
alter table public.teacher_points add column if not exists reviewed_at timestamptz;
alter table public.teacher_points add constraint points_status_valid check(status in ('pending','approved','rejected'));
alter table public.teacher_points add constraint points_source_valid check(source in ('teacher','principal_blank'));
alter table public.teacher_points add constraint points_nonnegative check(points>=0);
create table public.points_audit (
 id bigint generated always as identity primary key,
 point_id bigint not null, old_value jsonb, new_value jsonb,
 action text not null, actor_id uuid references public.profiles(id),
 occurred_at timestamptz not null default now()
);
alter table public.points_audit enable row level security;
create policy points_audit_principal on public.points_audit for select to authenticated using(public.my_role()='principal');
create policy points_audit_teacher on public.points_audit for select to authenticated using(
 exists(select 1 from public.teacher_points p where p.id=point_id and p.profile_id=auth.uid()));
create function public.log_points() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.points_audit(point_id,old_value,new_value,action,actor_id)
 values(new.id,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new),
 case when tg_op='INSERT' then 'submitted' when new.status<>old.status then 'reviewed' else 'edited' end,auth.uid());
 return new;
end $$;
create trigger points_history after insert or update on public.teacher_points for each row execute function public.log_points();

create function public.submit_points(target_profile uuid,target_date date,criterion text,score numeric,details text default null)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare actor text; ceiling numeric; existing public.teacher_points; result public.teacher_points;
begin
 actor:=public.my_role();
 if actor not in ('principal','teacher') then raise exception 'Unauthorized'; end if;
 if target_date is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid date'; end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teaching staff only'; end if;
 if actor='teacher' and target_profile<>auth.uid() then raise exception 'Can only score yourself'; end if;
 select max_points into ceiling from public.scoring_rules where criterion_key=criterion and active;
 if not found or ceiling is null or ceiling<=0 then raise exception 'Criterion needs a positive configured maximum'; end if;
 if (select frequency from public.scoring_rules where criterion_key=criterion)='weekly' and extract(isodow from target_date)<>1 then raise exception 'Weekly scores use Monday as period date'; end if;
 if (select frequency from public.scoring_rules where criterion_key=criterion)='monthly' and extract(day from target_date)<>1 then raise exception 'Monthly scores use the first of month'; end if;
 if score is null or score<0 or score>ceiling then raise exception 'Score outside allowed range'; end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first'; end if;
 perform pg_advisory_xact_lock(hashtext('points:'||target_profile::text||target_date::text||criterion));
 select * into existing from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key=criterion for update;
 if actor='principal' and found then raise exception 'Principal may score only a blank item; review the existing score instead'; end if;
 if actor='teacher' and found and (existing.status<>'pending' or existing.source<>'teacher') then raise exception 'Reviewed score cannot be edited'; end if;
 if found then
  update public.teacher_points set points=score,raw_value=score,note=left(details,1000),entered_by=auth.uid()
  where id=existing.id returning * into result;
 else
  insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at)
  values(target_profile,target_date,criterion,score,score,
   case when actor='principal' then 'approved' else 'pending' end,left(details,1000),auth.uid(),
   case when actor='principal' then 'principal_blank' else 'teacher' end,
   case when actor='principal' then auth.uid() else null end,
   case when actor='principal' then now() else null end) returning * into result;
 end if;
 return result;
end $$;
create function public.review_points(point_id bigint,decision text,approved_score numeric default null,reason text default null)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare item public.teacher_points; ceiling numeric; result public.teacher_points;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only'; end if;
 if decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
 select * into item from public.teacher_points where id=point_id for update;
 if not found or item.status<>'pending' or item.source<>'teacher' then raise exception 'Only pending teacher entries can be reviewed'; end if;
 if exists(select 1 from public.day_finalization where date=item.date and finalized_at is not null) then raise exception 'Reopen finalized day first'; end if;
 select max_points into ceiling from public.scoring_rules where criterion_key=item.criterion_key;
 if decision='approved' and (coalesce(approved_score,item.points)<0 or coalesce(approved_score,item.points)>ceiling) then raise exception 'Score outside allowed range'; end if;
 update public.teacher_points set status=decision,
 points=case when decision='approved' then coalesce(approved_score,item.points) else item.points end,
 note=case when reason is not null then left(reason,1000) else item.note end,
 reviewed_by=auth.uid(), reviewed_at=now() where id=point_id returning * into result;
 return result;
end $$;
revoke all on function public.submit_points(uuid,date,text,numeric,text) from public,anon;
revoke all on function public.review_points(bigint,text,numeric,text) from public,anon;
grant execute on function public.submit_points(uuid,date,text,numeric,text) to authenticated;
grant execute on function public.review_points(bigint,text,numeric,text) to authenticated;
revoke all on function public.log_points() from public,anon,authenticated;
-- Existing rules_write RLS is principal-only; direct points writes still have no RLS policy.
