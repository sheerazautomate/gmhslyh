-- Multiple separately auditable duties can occur on the same date.
-- A client-provided UUID makes an intentional retry idempotent.
alter table public.teacher_points add column event_key text not null default 'main';
alter table public.teacher_points drop constraint teacher_points_profile_id_date_criterion_key_key;
alter table public.teacher_points add constraint teacher_points_event_unique unique(profile_id,date,criterion_key,event_key);
alter table public.scoring_rules drop constraint active_frequency_required;
alter table public.scoring_rules add constraint active_frequency_required check(not active or coalesce(frequency in ('daily','weekly','monthly','per_duty'),false));
update public.scoring_rules set frequency='per_duty',active=true,entry_mode='teacher_submit',input_type='yes_no' where criterion_key='extra_duty';
create function public.submit_duty(target_profile uuid,target_date date,duty_key uuid,details text)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare actor text;result public.teacher_points;
begin
 actor:=public.my_role();
 if actor not in ('principal','teacher') then raise exception 'Unauthorized';end if;
 if duty_key is null or target_date is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid duty key or date';end if;
 if details is null or length(trim(details))=0 or length(details)>1000 then raise exception 'Describe this duty';end if;
 if actor='teacher' and target_profile<>auth.uid() then raise exception 'Can only submit your own duty';end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teaching staff only';end if;
 if not exists(select 1 from public.scoring_rules where criterion_key='extra_duty' and active and frequency='per_duty' and max_points>=1) then raise exception 'Duty rule is not enabled';end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at,event_key)
 values(target_profile,target_date,'extra_duty',1,1,case when actor='principal' then 'approved' else 'pending' end,trim(details),auth.uid(),
 case when actor='principal' then 'principal_blank' else 'teacher' end,
 case when actor='principal' then auth.uid() else null end,case when actor='principal' then now() else null end,duty_key::text)
 on conflict(profile_id,date,criterion_key,event_key) do nothing returning * into result;
 if not found then
  select * into result from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key='extra_duty' and event_key=duty_key::text;
 end if;
 return result;
end $$;
revoke all on function public.submit_duty(uuid,date,uuid,text) from public,anon;
grant execute on function public.submit_duty(uuid,date,uuid,text) to authenticated;
