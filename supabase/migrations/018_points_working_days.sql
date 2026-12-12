-- Daily/event scores must have a generated paper row. Principal can mark an exceptional
-- weekend/holiday as working in school_days before submitting a legitimate duty.
create or replace function public.guard_point_input() returns trigger language plpgsql security definer set search_path=public as $$
declare kind text;mode text;freq text;working boolean;changing boolean;
begin
 select input_type,entry_mode,frequency into kind,mode,freq from public.scoring_rules where criterion_key=new.criterion_key;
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
 return new;
end $$;
