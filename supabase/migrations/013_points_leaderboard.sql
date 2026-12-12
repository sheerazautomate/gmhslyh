-- Return aggregate monthly scores only, never other teachers' raw submissions.
-- Teachers see rankings only after the principal turns the setting on.
create function public.points_leaderboard(target_month date)
returns table(profile_id uuid,full_name text,total numeric,rank_position bigint)
language plpgsql stable security definer set search_path=public as $$
declare month_start date;month_end date;role_name text;
begin
 role_name:=public.my_role();
 if role_name not in ('principal','teacher') then raise exception 'Not authorized';end if;
 if role_name='teacher' and not coalesce((select (value #>> '{}')::boolean from public.settings where key='show_teacher_rank'),false) then
  raise exception 'Teacher ranking is disabled';
 end if;
 if target_month is null then raise exception 'Month required';end if;
 month_start:=date_trunc('month',target_month)::date;
 month_end:=(month_start+interval '1 month - 1 day')::date;
 return query
 with working_days as (
  select d::date as work_date from generate_series(month_start,least(month_end,(now() at time zone 'Asia/Karachi')::date),'1 day'::interval) d
  left join public.school_days sd on sd.date=d::date
  where coalesce(sd.is_working,not exists(
   select 1 from jsonb_array_elements_text(coalesce((select value from public.settings where key='weekend_days'),'[0]'::jsonb)) w
   where w::integer=extract(dow from d)::integer))
 ), manual as (
  select tp.profile_id,sum(tp.points) points from public.teacher_points tp
  where tp.status='approved' and tp.date between month_start and month_end group by tp.profile_id
 ), class_day as (
  select ci.profile_id,wd.work_date,count(*) assigned,count(a.class_id) recorded,
   avg(100.0*coalesce(a.teacher_reported_present,a.present)/nullif(a.strength_snapshot,0)) avg_pct,
   100.0*sum(coalesce(a.teacher_reported_present,a.present))/nullif(sum(a.strength_snapshot),0) total_pct
  from public.class_incharges ci cross join working_days wd
  left join public.daily_attendance a on a.class_id=ci.class_id and a.date=wd.work_date
  group by ci.profile_id,wd.work_date
 ), automatic as (
  select cd.profile_id,sum(coalesce((select (tier->>'points')::numeric from jsonb_array_elements(r.tiers) tier
   where (tier->>'min')::numeric<=case when coalesce((select value #>> '{}' from public.settings where key='points_multiclass_aggregation'),'average')='total' then cd.total_pct else cd.avg_pct end
   order by (tier->>'min')::numeric desc limit 1),0)) points
  from class_day cd join public.scoring_rules r on r.criterion_key='attendance' and r.entry_mode='automatic' and r.active
  where cd.assigned=cd.recorded and cd.assigned>0 and cd.avg_pct is not null and cd.total_pct is not null
  group by cd.profile_id
 ), totals as (
  select p.id,p.full_name,case when (select value from public.settings where key='points_monthly_cap')='null'::jsonb then
   coalesce(m.points,0)+coalesce(a.points,0)
   else least(coalesce(m.points,0)+coalesce(a.points,0),coalesce((select (value #>> '{}')::numeric from public.settings where key='points_monthly_cap'),999999999)) end sum_points
  from public.profiles p left join manual m on m.profile_id=p.id left join automatic a on a.profile_id=p.id
  where p.role='teacher' and p.active
 )
 select t.id,t.full_name,t.sum_points,dense_rank() over(order by t.sum_points desc)::bigint from totals t order by t.sum_points desc,t.full_name;
end $$;
revoke all on function public.points_leaderboard(date) from public,anon;
grant execute on function public.points_leaderboard(date) to authenticated;
