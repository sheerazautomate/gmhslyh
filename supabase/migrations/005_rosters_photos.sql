-- Phase 4: private student roster and optional teacher-submitted assembly evidence.
-- No photos are public and photos do not automatically award points.
create table public.student_roster (
 id bigint generated always as identity primary key,
 class_id integer not null references public.classes(id),
 roll_number text not null check(length(roll_number) between 1 and 40),
 student_name text not null check(length(student_name) between 1 and 150),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(class_id,roll_number)
);
alter table public.student_roster enable row level security;
create policy roster_read on public.student_roster for select to authenticated using(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)));
create policy roster_insert on public.student_roster for insert to authenticated with check(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)));
create policy roster_update on public.student_roster for update to authenticated using(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id))) with check(public.my_role()='principal' or (public.my_role()='teacher' and public.owns_class(class_id)));
create policy roster_delete on public.student_roster for delete to authenticated using(public.my_role()='principal');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('assembly-evidence','assembly-evidence',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
-- Path: class-id/YYYY-MM-DD/uploader-uuid/random.ext. A teacher can only upload to their own class.
-- Uploaded objects cannot be overwritten; only principal can remove mistaken evidence.
create policy evidence_read on storage.objects for select to authenticated using(bucket_id='assembly-evidence' and (public.my_role()='principal' or (public.my_role()='teacher' and (storage.foldername(name))[1] ~ '^[0-9]+$' and public.owns_class((storage.foldername(name))[1]::integer))));
create policy evidence_upload on storage.objects for insert to authenticated with check(
 bucket_id='assembly-evidence' and public.my_role() in ('principal','teacher')
 and (storage.foldername(name))[1] ~ '^[0-9]+$'
 and (storage.foldername(name))[2] ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 and (storage.foldername(name))[3]=auth.uid()::text
 and ((public.my_role()='principal') or public.owns_class((storage.foldername(name))[1]::integer))
);
create policy evidence_delete on storage.objects for delete to authenticated using(bucket_id='assembly-evidence' and public.my_role()='principal');
-- No public bucket, update policy, or anonymous privileges.
