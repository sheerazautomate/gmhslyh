-- Supabase may explicitly grant EXECUTE to anon on newly created public functions.
-- The role checks inside the RPCs are not a substitute for revoking that grant.
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.owns_class(integer) from public, anon;
revoke execute on function public.save_attendance(jsonb) from public, anon;
revoke execute on function public.set_day_finalization(date,boolean) from public, anon;
revoke execute on function public.unlock_attendance(integer,date) from public, anon;
revoke execute on function public.verify_attendance(integer,date,text,integer,integer,text) from public, anon;
-- These trigger functions are not browser-callable APIs.
revoke execute on function public.log_attendance() from public, anon, authenticated;
revoke execute on function public.guard_school_day() from public, anon, authenticated;
revoke execute on function public.reset_verification_on_teacher_edit() from public, anon, authenticated;
