-- Paper form 3, section 7. No rows of teacher_points are rewritten.
-- Scout frequency refers to missing Open Question 4 and stays disabled.
-- Extra duty is per event; the current one-row-per-date points key cannot represent
-- multiple duties on the same day, so it stays disabled until event entries exist.
alter table public.scoring_rules add column entry_mode text not null default 'teacher_submit'
 check(entry_mode in ('teacher_submit','principal_enter','automatic'));
update public.scoring_rules set
 label_en=v.label_en,label_ur=v.label_ur,frequency=v.frequency,input_type=v.input_type,
 tiers=v.tiers::jsonb,formula_type=v.formula_type,formula_config=v.formula_config::jsonb,
 entry_mode=v.entry_mode,active=v.active
from (values
 ('attendance','Student attendance','حاضری طلباء','daily','percent','[{"min":80,"points":1},{"min":90,"points":2}]','tiers','{}','automatic',true),
 ('uniform','Complete uniform','مکمل یونیفارم','daily','percent','[{"min":70,"points":1},{"min":80,"points":2},{"min":90,"points":3}]','tiers','{}','teacher_submit',true),
 ('lecture_diary','Lecture diary','لیکچر ڈائری','daily','yes_no','[]','manual','{}','teacher_submit',true),
 ('dress_code','Dress code','ڈریس کوڈ','daily','yes_no','[]','manual','{}','teacher_submit',true),
 ('result_file','Result file','رزلٹ فائل','monthly','percent','[{"min":90,"points":2},{"min":100,"points":5}]','tiers','{}','teacher_submit',true),
 ('assembly_photo','Assembly photo attendance (teachers)','اسمبلی تصویر حاضری (اساتذہ)','daily','yes_no','[]','manual','{}','teacher_submit',true),
 ('extra_duty','Extra duty','اضافی ڈیوٹی',null,'yes_no','[]','manual','{}','teacher_submit',false),
 ('classroom_decoration','Classroom decoration','کلاس روم ڈیکوریشن','monthly','choice','[]','manual','{}','teacher_submit',true),
 ('enrollment','Enrollment','انرولمنٹ','monthly','count','[{"min":1,"points":1},{"min":6,"points":2},{"min":11,"points":3}]','tiers','{"multiply_by_input":true}','teacher_submit',true),
 ('leave','Leave','چھٹی','monthly','count','[]','leave','{"starting_points":2,"deduction_per_leave":1}','teacher_submit',true),
 ('daily_behaviour','Daily behaviour','رویہ روزانہ','daily','choice','[]','manual','{}','teacher_submit',true),
 ('monthly_donation','Monthly donation','ماہانہ عطیہ','monthly','amount','[{"min":1000,"points":1},{"min":5000,"points":5},{"min":10000,"points":10}]','tiers','{}','teacher_submit',true),
 ('lesson_plan','Lesson plan','سبق کا منصوبہ','weekly','yes_no','[]','manual','{}','teacher_submit',true),
 ('scout_uniform','Scout uniform','اسکاؤٹ یونیفارم',null,'count','[]','scout','{"points_per_student":2,"required_students":5}','teacher_submit',false),
 ('social_media','Social media activity','سوشل میڈیا سرگرمی','weekly','yes_no','[]','manual','{}','teacher_submit',true)
) as v(criterion_key,label_en,label_ur,frequency,input_type,tiers,formula_type,formula_config,entry_mode,active)
where public.scoring_rules.criterion_key=v.criterion_key;
-- An unlimited tier-per-student rule is valid only with the explicit multiplier.
alter table public.scoring_rules drop constraint active_maximum_required;
alter table public.scoring_rules add constraint active_maximum_required check
 (not active or max_points>0 or (max_points is null and
 (formula_type='per_student' or (formula_type='tiers' and formula_config->>'multiply_by_input'='true'))));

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


create or replace function public.guard_point_input() returns trigger language plpgsql security definer set search_path=public as $$
declare kind text;mode text;
begin
 select input_type,entry_mode into kind,mode from public.scoring_rules where criterion_key=new.criterion_key;
 if mode='automatic' then raise exception 'Automatic criteria cannot be submitted manually';end if;
 if kind in ('yes_no','choice','count') and new.raw_value<>trunc(new.raw_value) then raise exception 'Whole number required';end if;
 if kind in ('yes_no','choice') and new.points<>trunc(new.points) then raise exception 'Whole points required';end if;
 if kind='yes_no' and (new.raw_value>1 or new.points>1) then raise exception 'Enter 0 or 1';end if;
 if kind='percent' and new.raw_value>100 then raise exception 'Percent above 100';end if;
 return new;
end $$;
create trigger points_input_guard before insert or update on public.teacher_points for each row execute function public.guard_point_input();
revoke all on function public.guard_point_input() from public,anon,authenticated;
