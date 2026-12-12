-- Secure daily score correction and visit locks. Apply after 020.
create or replace function public.submit_points(target_profile uuid,target_date date,criterion text,score numeric,details text default null)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare actor text;rule public.scoring_rules;existing public.teacher_points;result public.teacher_points;
 computed numeric; unit numeric; required_count numeric; starting numeric; deduction numeric; tier jsonb;
begin
 actor:=public.my_role();
 if actor not in ('principal','teacher') then raise exception 'Unauthorized';end if;
 if target_date is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid date';end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teaching staff only';end if;
 if actor='teacher' and target_profile<>auth.uid() then raise exception 'Can only score yourself';end if;
 if actor='teacher' and target_date<>(now() at time zone 'Asia/Karachi')::date then raise exception 'Teacher points are editable on the same day only';end if;
 select * into rule from public.scoring_rules where criterion_key=criterion and active;
 if not found or rule.frequency is null or rule.frequency not in ('daily','weekly','monthly') then raise exception 'Criterion needs an approved frequency';end if;
 if rule.frequency='weekly' and extract(isodow from target_date)<>1 then raise exception 'Weekly scores use Monday as period date';end if;
 if rule.frequency='monthly' and extract(day from target_date)<>1 then raise exception 'Monthly scores use the first of month';end if;
 if rule.entry_mode='automatic' then raise exception 'This criterion is calculated from attendance';end if;
 if actor='teacher' and rule.entry_mode='principal_enter' then raise exception 'Principal enters this criterion';end if;
 if score is null or score<0 then raise exception 'Input must be non-negative';end if;
 if rule.input_type in ('yes_no','choice','count') and score<>trunc(score) then raise exception 'Whole number required';end if;
 if rule.input_type='yes_no' and score>1 then raise exception 'Enter 0 or 1';end if;
 if rule.input_type='choice' and score>coalesce(rule.max_points,0) then raise exception 'Choice above maximum';end if;
 if rule.input_type='percent' and score>100 then raise exception 'Percent above 100';end if;
 case rule.formula_type
 when 'manual' then computed:=score;
 when 'scout' then
  unit:=(rule.formula_config->>'points_per_student')::numeric;
  required_count:=(rule.formula_config->>'required_students')::numeric;
  if unit is null or unit<0 or required_count is null or required_count<0 or required_count<>trunc(required_count) or score<>trunc(score) or score>required_count then raise exception 'Invalid scout rule or student count';end if;
  computed:=score*unit;
 when 'leave' then
  starting:=(rule.formula_config->>'starting_points')::numeric;
  deduction:=(rule.formula_config->>'deduction_per_leave')::numeric;
  if starting is null or starting<0 or deduction is null or deduction<0 or score<>trunc(score) then raise exception 'Invalid leave rule or count';end if;
  computed:=greatest(0,starting-score*deduction);
 when 'per_student' then
  unit:=(rule.formula_config->>'points_per_student')::numeric;
  if unit is null or unit<0 or score<>trunc(score) then raise exception 'Invalid per-student rule or count';end if;
  computed:=score*unit;
 when 'tiers' then
  if jsonb_typeof(rule.tiers)<>'array' or jsonb_array_length(rule.tiers)=0 then raise exception 'Tier table missing';end if;
  select t into tier from jsonb_array_elements(rule.tiers) t
  where (t->>'min')::numeric<=score order by (t->>'min')::numeric desc limit 1;
  if tier is null then computed:=0;
  else computed:=(tier->>'points')::numeric * case when rule.formula_config->>'multiply_by_input'='true' then score else 1 end;end if;
 else raise exception 'Unsupported formula';end case;
 if computed is null or computed<0 or (rule.max_points is not null and computed>rule.max_points) then raise exception 'Score outside configured maximum';end if;
 if rule.max_points is null and not (rule.formula_type='per_student' or (rule.formula_type='tiers' and rule.formula_config->>'multiply_by_input'='true')) then raise exception 'Set a maximum for this rule';end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 perform pg_advisory_xact_lock(hashtext('points:'||target_profile::text||target_date::text||criterion));
 select * into existing from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key=criterion and event_key='main' for update;

 if actor='teacher' and found and (existing.status<>'pending' or existing.source<>'teacher') then raise exception 'Reviewed score cannot be edited';end if;
 if found then
  update public.teacher_points set points=computed,raw_value=score,note=left(details,1000),entered_by=auth.uid(),
   status=case when actor='principal' then 'approved' else status end,
   source=case when actor='principal' then 'principal_blank' else source end,
   reviewed_by=case when actor='principal' then auth.uid() else reviewed_by end,
   reviewed_at=case when actor='principal' then now() else reviewed_at end
  where id=existing.id returning * into result;
 else
  insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at)
  values(target_profile,target_date,criterion,score,computed,case when actor='principal' then 'approved' else 'pending' end,left(details,1000),auth.uid(),case when actor='principal' then 'principal_blank' else 'teacher' end,case when actor='principal' then auth.uid() else null end,case when actor='principal' then now() else null end) returning * into result;
 end if;
 return result;
end $$;


create or replace function public.guard_point_input() returns trigger language plpgsql security definer set search_path=public as $$
declare kind text;mode text;freq text;working boolean;changing boolean;
begin
 perform pg_advisory_xact_lock(hashtext('school-day:'||new.date::text));
 select input_type,entry_mode,frequency into kind,mode,freq from public.scoring_rules where criterion_key=new.criterion_key;
 if public.my_role()='teacher' then
  if new.date<>(now() at time zone 'Asia/Karachi')::date then raise exception 'Teacher points are editable on the same day only';end if;
  if exists(select 1 from public.teacher_visit_locks where profile_id=new.profile_id and date=new.date and locked) then raise exception 'Principal visit locked teacher points';end if;
  if exists(select 1 from public.class_visits v join public.class_incharges ci on ci.class_id=v.class_id where v.date=new.date and v.locked and ci.profile_id=new.profile_id) then raise exception 'Principal class visit locked teacher points';end if;
 end if;
 if mode='automatic' then raise exception 'Automatic criteria cannot be submitted manually';end if;
 if kind in ('yes_no','choice','count') and new.raw_value<>trunc(new.raw_value) then raise exception 'Whole number required';end if;
 if kind in ('yes_no','choice') and new.points<>trunc(new.points) then raise exception 'Whole points required';end if;
 if kind='yes_no' and (new.raw_value>1 or new.points>1) then raise exception 'Enter 0 or 1';end if;
 if kind='percent' and new.raw_value>100 then raise exception 'Percent above 100';end if;
 if tg_op='INSERT' then changing:=true;else changing:=new.raw_value is distinct from old.raw_value or new.date is distinct from old.date;end if;
 if freq in ('daily','per_duty','per_update') and changing then
  select is_working into working from public.school_days where date=new.date;
  if working is null then
   working:=not exists(select 1 from jsonb_array_elements_text(coalesce((select value from public.settings where key='weekend_days'),'[0]'::jsonb)) w
   where w::integer=extract(dow from new.date)::integer);
  end if;
  if not working then raise exception 'Mark this date as working before entering daily or event points';end if;
 end if;
 if public.my_role()='principal' and new.source='principal_blank' then
  perform public.set_teacher_visit_lock(new.profile_id,new.date,true);
 end if;
 return new;
end $$;

-- The teacher visit also protects assigned attendance forms. The principal can still
-- correct a teacher submission; both versions remain in attendance_audit.
create or replace function public.guard_visit_lock() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if public.my_role()='teacher' and (
  exists(select 1 from public.class_visits where class_id=new.class_id and date=new.date and locked)
  or exists(select 1 from public.teacher_visit_locks tv join public.class_incharges ci on ci.profile_id=tv.profile_id
   where ci.class_id=new.class_id and tv.date=new.date and tv.locked and tv.profile_id=auth.uid())
 ) then raise exception 'Principal visit locked this class. Ask the principal to unlock';end if;
 return new;
end $$;
create function public.preserve_teacher_report_on_visit() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if public.my_role()='principal' and old.source='teacher' and new.source='principal_on_behalf' then
  new.teacher_reported_present:=coalesce(old.teacher_reported_present,old.present);
  new.teacher_reported_assembly:=coalesce(old.teacher_reported_assembly,old.assembly_present);
  new.verification:='corrected';new.verified_by:=auth.uid();new.verified_at:=now();
 end if;
 return new;
end $$;
create trigger preserve_teacher_report_before_visit before update on public.daily_attendance
for each row execute function public.preserve_teacher_report_on_visit();
revoke all on function public.preserve_teacher_report_on_visit() from public,anon,authenticated;

-- A principal attendance entry also locks the assigned teachers' daily points.
create function public.lock_teacher_points_after_principal_attendance() returns trigger language plpgsql security definer set search_path=public as $$
declare assigned uuid;
begin
 if public.my_role()='principal' and new.source='principal_on_behalf' then
  for assigned in select profile_id from public.class_incharges where class_id=new.class_id loop
   perform public.set_teacher_visit_lock(assigned,new.date,true);
  end loop;
 end if;
 return new;
end $$;
create trigger principal_attendance_locks_points after insert or update on public.daily_attendance
for each row execute function public.lock_teacher_points_after_principal_attendance();
revoke all on function public.lock_teacher_points_after_principal_attendance() from public,anon,authenticated;

-- Principal may revise or reject an individual per-duty/event observation, even after
-- the teacher submitted first. points_audit retains the earlier row.
create function public.principal_observe_point_event(point_id bigint,decision text,reason text)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare item public.teacher_points;result public.teacher_points;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only';end if;
 if decision not in ('approved','rejected') or reason is null or length(trim(reason))=0 or length(reason)>1000 then raise exception 'Decision and observation required';end if;
 select * into item from public.teacher_points where id=point_id for update;
 if not found or item.event_key='main' then raise exception 'An event record is required';end if;
 if exists(select 1 from public.day_finalization where date=item.date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 perform public.set_teacher_visit_lock(item.profile_id,item.date,true);
 update public.teacher_points set status=decision,note=trim(reason),source='principal_blank',
  entered_by=auth.uid(),reviewed_by=auth.uid(),reviewed_at=now()
 where id=point_id returning * into result;
 return result;
end $$;
revoke all on function public.principal_observe_point_event(bigint,text,text) from public,anon;
grant execute on function public.principal_observe_point_event(bigint,text,text) to authenticated;
