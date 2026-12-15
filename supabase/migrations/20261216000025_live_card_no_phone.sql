-- Card payers for a live class give no phone number: they type their card on
-- Sifalo's page. So a registration's phone may now be empty.
alter table public.live_registrations alter column phone drop not null;

create or replace function public.reserve_live_seat(p_user uuid, p_class_id uuid, p_phone text, p_level text, p_preferred_time text, p_channel text)
 returns table(registration_id uuid, amount numeric, currency text, title text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  cls public.live_classes%rowtype;
  -- Card payers give no number (they type their card on Sifalo's page).
  v_phone text := case when p_channel = 'CARD' and coalesce(btrim(p_phone), '') = '' then null
                       else public.normalize_live_phone(p_phone) end;
  v_name text;
  existing public.live_registrations%rowtype;
  taken integer;
  v_id uuid;
begin
  select * into cls from public.live_classes
  where id = p_class_id and is_published
  for update;
  if not found then
    raise exception 'Fasalkan lama helin.';
  end if;
  if not cls.registration_open then
    raise exception 'Diiwaangelinta fasalkan waa xiran tahay.';
  end if;
  if coalesce(cls.price, 0) <= 0 then
    raise exception 'Fasalkan waa bilaash, lacag looma baahna.';
  end if;
  if v_phone is not null and v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if p_level is null or p_level not in ('beginner', 'some', 'experienced') then
    raise exception 'Fadlan dooro heerkaaga.';
  end if;
  if p_preferred_time is null or p_preferred_time not in ('morning', 'afternoon', 'evening', 'any') then
    raise exception 'Fadlan dooro waqtiga kuu fiican.';
  end if;

  delete from public.live_registrations
  where class_id = p_class_id and status = 'pending'
    and created_at <= now() - interval '10 minutes';

  select * into existing from public.live_registrations
  where class_id = p_class_id and user_id = p_user;
  if found and existing.status = 'pending' and coalesce(existing.payment_channel, '') <> 'CARD' then
    raise exception 'Lacag bixin ayaa socota. Fadlan ansixi codsiga taleefankaaga, ama 10 daqiiqo kadib isku day.';
  end if;
  if found and existing.status not in ('cancelled', 'pending') and not existing.on_waitlist then
    raise exception 'Horay ayaad kursi ugu haysatay fasalkan.';
  end if;

  select count(*) into taken from public.live_registrations r
  where r.class_id = p_class_id and public.live_seat_counts(r)
    and r.user_id is distinct from p_user;
  if taken >= cls.seats then
    raise exception 'FULL';
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Arday') into v_name
  from public.profiles where id = p_user;

  delete from public.live_registrations
  where class_id = p_class_id
    and (user_id = p_user or (phone = v_phone and (status = 'cancelled' or user_id is null)));
  if v_phone is not null and exists (select 1 from public.live_registrations where class_id = p_class_id and phone = v_phone) then
    raise exception 'Lambarkan WhatsApp qof kale ayaa fasalkan ku isticmaalay.';
  end if;

  insert into public.live_registrations
    (class_id, user_id, name, phone, city, level, preferred_time, on_waitlist,
     status, amount, currency, payment_channel)
  values
    (p_class_id, p_user, left(coalesce(v_name, 'Arday'), 80), v_phone, '', p_level, p_preferred_time, false,
     'pending', cls.price, cls.currency, p_channel)
  returning id into v_id;

  return query select v_id, cls.price, cls.currency, cls.title;
end;
$function$;

revoke execute on function public.reserve_live_seat(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.reserve_live_seat(uuid, uuid, text, text, text, text) to service_role;
