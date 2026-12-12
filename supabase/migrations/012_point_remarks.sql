-- Paper-form Remarks column, separate from numeric criteria.
create table public.teacher_point_remarks (
 profile_id uuid not null references public.profiles(id),
 date date not null,
 text text not null check(length(text)<=1000),
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now(),
 primary key(profile_id,date)
);
alter table public.teacher_point_remarks enable row level security;
create policy remarks_read on public.teacher_point_remarks for select to authenticated using(public.my_role()='principal' or profile_id=auth.uid());
create policy remarks_write on public.teacher_point_remarks for insert to authenticated with check(public.my_role()='principal' and updated_by=auth.uid());
create policy remarks_update on public.teacher_point_remarks for update to authenticated using(public.my_role()='principal') with check(public.my_role()='principal' and updated_by=auth.uid());
create table public.teacher_point_remarks_audit (
 id bigint generated always as identity primary key,
 profile_id uuid not null,date date not null,old_value jsonb,new_value jsonb,
 actor_id uuid references public.profiles(id),occurred_at timestamptz not null default now()
);
alter table public.teacher_point_remarks_audit enable row level security;
create policy remarks_audit_principal on public.teacher_point_remarks_audit for select to authenticated using(public.my_role()='principal');
create function public.log_point_remark() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.teacher_point_remarks_audit(profile_id,date,old_value,new_value,actor_id)
 values(new.profile_id,new.date,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new),auth.uid());
 return new;
end $$;
create trigger point_remark_audit after insert or update on public.teacher_point_remarks for each row execute function public.log_point_remark();
revoke all on function public.log_point_remark() from public,anon,authenticated;
