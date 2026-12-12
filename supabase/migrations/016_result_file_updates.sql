-- Configurable per-update result file option; monthly remains the paper assumption default.
alter table public.scoring_rules drop constraint active_frequency_required;
alter table public.scoring_rules add constraint active_frequency_required check(not active or coalesce(frequency in ('daily','weekly','monthly','per_duty','per_update'),false));
create function public.submit_scoring_update(target_profile uuid,target_date date,update_key uuid,criterion text,raw numeric,details text)
returns public.teacher_points language plpgsql security definer set search_path=public as $$
declare actor text;rule public.scoring_rules;result public.teacher_points;calculated numeric;
begin
 actor:=public.my_role();
 if actor not in ('principal','teacher') then raise exception 'Unauthorized';end if;
 if update_key is null or target_date is null or target_date>(now() at time zone 'Asia/Karachi')::date then raise exception 'Invalid update key or date';end if;
 if details is null or length(trim(details))=0 or length(details)>1000 then raise exception 'Describe this update';end if;
 if actor='teacher' and target_profile<>auth.uid() then raise exception 'Can only submit your own update';end if;
 if not exists(select 1 from public.profiles where id=target_profile and role='teacher' and active) then raise exception 'Active teaching staff only';end if;
 select * into rule from public.scoring_rules where criterion_key=criterion and active and frequency='per_update';
 if not found or rule.formula_type<>'tiers' or rule.input_type<>'percent' or rule.entry_mode='automatic' or rule.max_points is null then raise exception 'Criterion is not a tiered per-update rule';end if;
 if actor='teacher' and rule.entry_mode='principal_enter' then raise exception 'Principal enters this criterion';end if;
 if raw is null or raw<0 or raw>100 then raise exception 'Percent must be between 0 and 100';end if;
 select (tier->>'points')::numeric into calculated from jsonb_array_elements(rule.tiers) tier
 where (tier->>'min')::numeric<=raw order by (tier->>'min')::numeric desc limit 1;
 calculated:=coalesce(calculated,0);
 if calculated<0 or calculated>rule.max_points then raise exception 'Calculated points exceed maximum';end if;
 if exists(select 1 from public.day_finalization where date=target_date and finalized_at is not null) then raise exception 'Reopen finalized day first';end if;
 insert into public.teacher_points(profile_id,date,criterion_key,raw_value,points,status,note,entered_by,source,reviewed_by,reviewed_at,event_key)
 values(target_profile,target_date,criterion,raw,calculated,case when actor='principal' then 'approved' else 'pending' end,trim(details),auth.uid(),
 case when actor='principal' then 'principal_blank' else 'teacher' end,
 case when actor='principal' then auth.uid() else null end,case when actor='principal' then now() else null end,update_key::text)
 on conflict(profile_id,date,criterion_key,event_key) do nothing returning * into result;
 if not found then
  select * into result from public.teacher_points where profile_id=target_profile and date=target_date and criterion_key=criterion and event_key=update_key::text;
 end if;
 return result;
end $$;
revoke all on function public.submit_scoring_update(uuid,date,uuid,text,numeric,text) from public,anon;
grant execute on function public.submit_scoring_update(uuid,date,uuid,text,numeric,text) to authenticated;
