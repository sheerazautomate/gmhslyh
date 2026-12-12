-- Configurable formula engine. Only the two fully specified rules are seeded here.
-- The linked plan.md section 7 must be supplied before other frequency/tier defaults can be seeded.
alter table public.scoring_rules add column formula_type text not null default 'manual'
 check(formula_type in ('manual','scout','leave','per_student','tiers'));
alter table public.scoring_rules add column formula_config jsonb not null default '{}'::jsonb
 check(jsonb_typeof(formula_config)='object');
insert into public.settings(key,value) values('points_monthly_cap','null'::jsonb) on conflict(key) do nothing;
insert into public.scoring_rules(criterion_key,label_ur,label_en,frequency,input_type,tiers,entered_by,active,max_points,formula_type,formula_config)
values
 ('leave','چھٹیاں','Leave','monthly','number','[]','teacher',true,2,'leave','{"starting_points":2,"deduction_per_leave":1}'),
 ('scout_uniform','اسکاؤٹ یونیفارم','Scout uniform',null,'number','[]','teacher',false,10,'scout','{"points_per_student":2,"required_students":5}')
on conflict(criterion_key) do nothing;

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
 select * into rule from public.scoring_rules where criterion_key=criterion and active;
 if not found or rule.frequency not in ('daily','weekly','monthly') then raise exception 'Criterion needs an approved frequency';end if;
 if rule.frequency='weekly' and extract(isodow from target_date)<>1 then raise exception 'Weekly scores use Monday as period date';end if;
 if rule.frequency='monthly' and extract(day from target_date)<>1 then raise exception 'Monthly scores use the first of month';end if;
 if score is null or score<0 then raise exception 'Input must be non-negative';end if;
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
  if tier is null then raise exception 'No tier matches this input';end if;
  computed:=(tier->>'points')::numeric;
 else raise exception 'Unsupported formula';end case;
 if computed is null or computed<0 or (rule.max_points is not null and computed>rule.max_points) then raise exception 'Score outside configured maximum';end if;
 if rule.max_points is null and rule.formula_type not in ('per_student') then raise exception 'Set a maximum for this rule';end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 perform pg_advisory_xact_lock(hashtext('points:'||target_profile::text||target_date::text||criterion));
 select * into existing from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key=criterion for update;
 if actor='principal' and found then raise exception 'Principal may score only a blank item; review the existing score instead';end if;
 if actor='teacher' and found and (existing.status<>'pending' or existing.source<>'teacher') then raise exception 'Reviewed score cannot be edited';end if;
 if found then
  update public.teacher_points set points=computed,raw_value=score,note=left(details,1000),entered_by=auth.uid()
  where id=existing.id returning * into result;
 else
  insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at)
  values(target_profile,target_date,criterion,score,computed,case when actor='principal' then 'approved' else 'pending' end,left(details,1000),auth.uid(),case when actor='principal' then 'principal_blank' else 'teacher' end,case when actor='principal' then auth.uid() else null end,case when actor='principal' then now() else null end) returning * into result;
 end if;
 return result;
end $$;

create or replace function public.review_points(point_id bigint,decision text,approved_score numeric default null,reason text default null)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare item public.teacher_points;rule public.scoring_rules;result public.teacher_points;
begin
 if public.my_role()<>'principal' then raise exception 'Principal only';end if;
 if decision not in ('approved','rejected') then raise exception 'Invalid decision';end if;
 select * into item from public.teacher_points where id=point_id for update;
 if not found or item.status<>'pending' or item.source<>'teacher' then raise exception 'Only pending teacher entries can be reviewed';end if;
 if exists(select 1 from public.day_finalization where date=item.date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 select * into rule from public.scoring_rules where criterion_key=item.criterion_key;
 if decision='approved' and rule.formula_type<>'manual' and approved_score is distinct from item.points and approved_score is not null then raise exception 'Calculated scores cannot be manually overridden; adjust the rule or reject with a reason';end if;
 if decision='approved' and rule.formula_type='manual' and (coalesce(approved_score,item.points)<0 or rule.max_points is null or coalesce(approved_score,item.points)>rule.max_points) then raise exception 'Score outside configured maximum';end if;
 update public.teacher_points set status=decision,points=case when decision='approved' then coalesce(approved_score,item.points) else item.points end,
 note=case when reason is not null then left(reason,1000) else item.note end,reviewed_by=auth.uid(),reviewed_at=now()
 where id=point_id returning * into result;
 return result;
end $$;
