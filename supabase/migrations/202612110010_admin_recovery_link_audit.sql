begin;
create or replace function public.kopcode_admin_authorize_recovery_link(p_email text)
returns boolean language plpgsql security definer set search_path='' as $fn$
declare v_email text; v_target uuid; v_last timestamptz;
begin
 if not kopcode_admin_private.authorized() then raise exception 'Acesso restrito' using errcode='42501'; end if;
 v_email:=lower(btrim(coalesce(p_email,'')));
 if length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'E-mail inválido'; end if;
 select id into v_target from auth.users where lower(email)=v_email;
 if v_target is null then raise exception 'Conta não encontrada'; end if;
 select max(created_at) into v_last from kopcode_admin_private.audit
 where actor=(select auth.uid()) and action='gerar_link_recuperacao' and after_data->>'email'=v_email;
 if v_last>now()-interval '90 seconds' then raise exception 'Aguarde 90 segundos antes de gerar outro link para esta conta'; end if;
 insert into kopcode_admin_private.audit(actor,shop_id,action,before_data,after_data)
 values(auth.uid(),(select id from public.barbershops where owner_id=v_target limit 1),
 'gerar_link_recuperacao',null,jsonb_build_object('email',v_email,'user_id',v_target));
 return true;
end;
$fn$;
revoke all on function public.kopcode_admin_authorize_recovery_link(text) from public,anon,authenticated;
grant execute on function public.kopcode_admin_authorize_recovery_link(text) to authenticated;
commit;