-- Public booking appearance, independent of branding and staff panel preferences.
ALTER TABLE public.barbershops ADD COLUMN IF NOT EXISTS public_theme text NOT NULL DEFAULT 'light' CHECK (public_theme IN ('light','dark'));

CREATE OR REPLACE FUNCTION public.get_public_shop(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', bs.id,
    'name', bs.name,
    'slug', bs.slug,
    'phone', bs.phone,
    'description', bs.description,
    'address', bs.address,
    'logo_url', bs.logo_url,
    'cover_url', bs.cover_url,
    'theme_color', bs.theme_color,
    'public_theme', bs.public_theme,
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description,
        'price', s.price, 'duration_minutes', s.duration_minutes,
        'photo_url', s.photo_url
      ) order by s.name)
      from public.services s
      where s.barbershop_id = bs.id and s.active = true
    ), '[]'::jsonb),
    'barbers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.name, 'photo_url', b.photo_url
      ) order by b.name)
      from public.barbers b
      where b.barbershop_id = bs.id and b.active = true
    ), '[]'::jsonb)
  )
  from public.barbershops bs
  where bs.slug = lower(trim(p_slug)) and bs.active = true
  limit 1;
$function$;
