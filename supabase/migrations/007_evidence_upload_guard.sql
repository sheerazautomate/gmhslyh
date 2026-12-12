-- Photos are evidence of teacher attendance: teachers upload only on the same day.
-- A principal may add evidence on earlier days. Do not accept nested paths.
alter policy evidence_upload on storage.objects with check(
 bucket_id='assembly-evidence' and public.my_role() in ('principal','teacher')
 and array_length(storage.foldername(name),1)=3
 and (storage.foldername(name))[1] ~ '^[0-9]+$'
 and (storage.foldername(name))[2] ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 and (storage.foldername(name))[2] <= (now() at time zone 'Asia/Karachi')::date::text
 and (public.my_role()='principal' or (storage.foldername(name))[2]=(now() at time zone 'Asia/Karachi')::date::text)
 and (storage.foldername(name))[3]=auth.uid()::text
 and (public.my_role()='principal' or public.owns_class((storage.foldername(name))[1]::integer))
);
