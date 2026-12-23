-- "Macallin Gaar ah": the student types their name. Without one (the site version
-- before this change) the account's name is used, as before.
drop function public.request_solo_class(text, text, boolean, text, smallint, boolean, text);

create function public.request_solo_class(
  p_category text, p_coded text, p_has_computer boolean, p_day_part text,
  p_months smallint, p_ready_to_pay boolean, p_phone text, p_name text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_user uuid := auth.uid();
  v_phone text := public.normalize_live_phone(p_phone);
  plan public.solo_plans%rowtype;
  v_name text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_class uuid;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Fadlan gal akoonkaaga marka hore.';
  end if;
  select * into plan from public.solo_plans where category = p_category;
  if not found or not plan.is_open or plan.price is null then
    raise exception 'Fasalkan hadda ma furna.';
  end if;
  if p_coded is null or p_coded not in ('no', 'some', 'yes') or p_has_computer is null
     or p_day_part is null or p_day_part not in ('morning', 'afternoon', 'evening')
     or p_months is null or p_months not between 1 and 3 or p_ready_to_pay is null then
    raise exception 'Fadlan ka jawaab su''aalaha oo dhan.';
  end if;
  if v_phone is null or v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if char_length(v_name) not between 2 and 80 then
    raise exception 'Fadlan qor magacaaga.';
  end if;

  perform pg_advisory_xact_lock(hashtext('solo-' || v_user::text));
  if exists (select 1 from public.solo_requests r
             where r.user_id = v_user
               and (r.status = 'new'
                    or (r.status = 'approved' and not exists (
                          select 1 from public.live_registrations g
                          where g.class_id = r.class_id and g.status = 'paid')))) then
    raise exception 'Horay ayaad codsi u dirtay.';
  end if;
  if (select count(*) from public.solo_requests
      where user_id = v_user and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Codsiyo badan ayaad maanta dirtay. Fadlan berri isku day.';
  end if;

  if v_name is null then
    select left(nullif(btrim(full_name), ''), 80) into v_name from public.profiles where id = v_user;
  end if;
  insert into public.live_classes
    (category, title, duration_minutes, weeks, seats, price, currency, is_published, registration_open, for_user)
  values
    (p_category, case p_category when 'mobile' then 'Mobile App · 1-1' else 'Website · 1-1' end,
     90, 4 * p_months, 1, plan.price * p_months, plan.currency, true, true, v_user)
  returning id into v_class;
  insert into public.solo_requests
    (user_id, name, phone, category, coded, has_computer, day_part, months, ready_to_pay, price, currency, class_id)
  values
    (v_user, coalesce(v_name, 'Arday'), v_phone, p_category, p_coded, p_has_computer,
     p_day_part, p_months, p_ready_to_pay, plan.price * p_months, plan.currency, v_class)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.request_solo_class(text, text, boolean, text, smallint, boolean, text, text) from public, anon;
grant execute on function public.request_solo_class(text, text, boolean, text, smallint, boolean, text, text) to authenticated;
