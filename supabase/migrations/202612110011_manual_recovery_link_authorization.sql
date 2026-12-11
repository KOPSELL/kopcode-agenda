begin;
-- Use the new centralized authorization/rate-limit policy for the existing Edge Function.
create or replace function public.kopcode_admin_authorize_recovery_link(p_email text)
returns boolean language plpgsql security definer set search_path=''
as $fn$
declare v_id uuid;v_email text;
begin
  if not kopcode_admin_private.authorized() then raise exception 'Acesso restrito' using errcode='42501'; end if;
  v_email:=lower(btrim(coalesce(p_email,'')));
  select id into v_id from auth.users where lower(email)=v_email;
  if v_id is null then raise exception 'Conta não encontrada'; end if;
  perform public.kopcode_admin_prepare_recovery(v_id,v_email);
  return true;
end;
$fn$;
revoke all on function public.kopcode_admin_authorize_recovery_link(text) from public,anon,authenticated;
grant execute on function public.kopcode_admin_authorize_recovery_link(text) to authenticated;
commit;