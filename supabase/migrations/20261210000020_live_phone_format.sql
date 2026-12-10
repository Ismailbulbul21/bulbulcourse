-- Store every live-class phone number in one format (digits only, with
-- the country code), so the same number typed as 061…, 61…, +252 61…
-- or 00252 61… counts as one person and the duplicate check works.
-- Somali numbers without a country code get 252 added.
create or replace function public.normalize_live_phone(p text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when d ~ '^00' then substr(d, 3)
    when d ~ '^0[0-9]{9}$' then '252' || substr(d, 2)
    when d ~ '^[67][0-9]{8}$' then '252' || d
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) s;
$$;

revoke execute on function public.normalize_live_phone(text) from public, anon, authenticated;

alter table public.live_registrations drop constraint live_registrations_phone_check;
alter table public.live_registrations
  add constraint live_registrations_phone_check check (phone ~ '^[0-9]{7,15}$');

create or replace function public.register_for_live_class(
  p_class_id uuid,
  p_name text,
  p_phone text,
  p_city text,
  p_level text,
  p_preferred_time text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  cls public.live_classes%rowtype;
  v_phone text := public.normalize_live_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_city text := btrim(coalesce(p_city, ''));
  taken integer;
  recent integer;
  waitlist boolean;
begin
  -- Lock the class row so two people can't take the last seat at once.
  select * into cls from public.live_classes
  where id = p_class_id and is_published
  for update;
  if not found then
    raise exception 'Fasalkan lama helin.';
  end if;
  if not cls.registration_open then
    raise exception 'Diiwaangelinta fasalkan waa xiran tahay.';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Fadlan qor magacaaga.';
  end if;
  if v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if char_length(v_city) > 80 then
    raise exception 'Magaca magaalada waa dheer yahay.';
  end if;
  if p_level is null or p_level not in ('beginner', 'some', 'experienced') then
    raise exception 'Fadlan dooro heerkaaga.';
  end if;
  if p_preferred_time is null or p_preferred_time not in ('morning', 'afternoon', 'evening', 'any') then
    raise exception 'Fadlan dooro waqtiga kuu fiican.';
  end if;

  if exists (select 1 from public.live_registrations
             where class_id = p_class_id and phone = v_phone) then
    raise exception 'Lambarkan horay ayuu isugu diiwaangeliyay fasalkan.';
  end if;

  -- Spam protection: 3 per phone per hour, 60 site-wide per hour.
  select count(*) into recent from public.live_registrations
  where phone = v_phone and created_at > now() - interval '1 hour';
  if recent >= 3 then
    raise exception 'Isku day badan ayaa lambarkan ka yimid. Fadlan saacad kadib isku day.';
  end if;
  select count(*) into recent from public.live_registrations
  where created_at > now() - interval '1 hour';
  if recent >= 60 then
    raise exception 'Dad badan ayaa hadda is diiwaangelinaya. Fadlan wax yar kadib isku day.';
  end if;

  select count(*) into taken from public.live_registrations
  where class_id = p_class_id and not on_waitlist and status <> 'cancelled';
  waitlist := taken >= cls.seats;

  insert into public.live_registrations
    (class_id, name, phone, city, level, preferred_time, on_waitlist)
  values
    (p_class_id, v_name, v_phone, v_city, p_level, p_preferred_time, waitlist);

  return case when waitlist then 'waitlist' else 'registered' end;
end;
$$;

revoke execute on function public.register_for_live_class(uuid, text, text, text, text, text) from public;
grant execute on function public.register_for_live_class(uuid, text, text, text, text, text) to anon, authenticated;
