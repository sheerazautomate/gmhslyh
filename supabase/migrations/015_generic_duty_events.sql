-- A principal may change any criterion's frequency to per_duty; don't hardcode a key.
drop function public.submit_duty(uuid,date,uuid,text);
create function public.submit_duty(target_profile uuid,target_date date,duty_key uuid,criterion text,details text)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare actor text;rule public.scoring_rules;result public.teacher_points;
begin
 actor:=public.my_role();
 if actor not in ('principal','teacher') then raise exception 'Unauthorized';end if;
 if duty_key is null or target_date is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid duty key or date';end if;
 if details is null or length(trim(details))=0 or length(details)>1000 then raise exception 'Describe this duty';end if;
 if actor='teacher' and target_profile<>auth.uid() then raise exception 'Can only submit your own duty';end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teaching staff only';end if;
 select * into rule from public.scoring_rules where criterion_key=criterion and active and frequency='per_duty';
 if not found or rule.formula_type<>'manual' or rule.input_type<>'yes_no' or rule.max_points<1 or rule.entry_mode='automatic' then raise exception 'Criterion is not a one-point per-duty rule';end if;
 if actor='teacher' and rule.entry_mode='principal_enter' then raise exception 'Principal enters this criterion';end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at,event_key)
 values(target_profile,target_date,criterion,1,1,case when actor='principal' then 'approved' else 'pending' end,trim(details),auth.uid(),
 case when actor='principal' then 'principal_blank' else 'teacher' end,
 case when actor='principal' then auth.uid() else null end,case when actor='principal' then now() else null end,duty_key::text)
 on conflict(profile_id,date,criterion_key,event_key) do nothing returning * into result;
 if not found then
  select * into result from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key=criterion and event_key=duty_key::text;
 end if;
 return result;
end $$;
revoke all on function public.submit_duty(uuid,date,uuid,text,text) from public,anon;
grant execute on function public.submit_duty(uuid,date,uuid,text,text) to authenticated;
