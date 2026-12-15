-- Sifalo Pay: eDahab (phone PIN prompt) and Card (Sifalo's hosted page),
-- next to WaafiPay, which keeps EVC / ZAAD / SAHAL.

-- 1. New payment methods on courses and live classes.
alter table public.purchases drop constraint if exists purchases_payment_channel_check;
alter table public.purchases add constraint purchases_payment_channel_check
  check (payment_channel = any (array['EVC', 'ZAAD', 'SAHAL', 'EDAHAB', 'CARD']));

alter table public.live_registrations drop constraint if exists live_registrations_payment_channel_check;
alter table public.live_registrations add constraint live_registrations_payment_channel_check
  check (payment_channel = any (array['EVC', 'ZAAD', 'SAHAL', 'EDAHAB', 'CARD']));

-- 2. One row per Sifalo attempt. Its id is the order_id sent to Sifalo.
--    Only the edge functions (service role) touch it.
create table if not exists public.sifalo_payments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('course', 'live')),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  purchase_id uuid references public.purchases (id) on delete set null,
  class_id uuid references public.live_classes (id) on delete set null,
  registration_id uuid,
  gateway text not null check (gateway in ('edahab', 'checkout')),
  amount numeric not null check (amount > 0),
  currency text not null default 'USD',
  phone text,
  level text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  sid text,
  payment_type text,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A Sifalo payment can unlock only one order.
create unique index if not exists sifalo_payments_sid_key on public.sifalo_payments (sid) where sid is not null;
create index if not exists sifalo_payments_user_idx on public.sifalo_payments (user_id, created_at desc);

alter table public.sifalo_payments enable row level security;
revoke all on public.sifalo_payments from anon, authenticated;

-- Webhook deliveries already handled (Sifalo may send the same one twice).
create table if not exists public.sifalo_webhook_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);
alter table public.sifalo_webhook_events enable row level security;
revoke all on public.sifalo_webhook_events from anon, authenticated;

-- 3. A student who left the card page without paying can start again
--    straight away, instead of waiting 10 minutes for the held seat to expire.
create or replace function public.reserve_live_seat(p_user uuid, p_class_id uuid, p_phone text, p_level text, p_preferred_time text, p_channel text)
 returns table(registration_id uuid, amount numeric, currency text, title text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  cls public.live_classes%rowtype;
  v_phone text := public.normalize_live_phone(p_phone);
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
  if v_phone !~ '^[0-9]{7,15}$' then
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
  if exists (select 1 from public.live_registrations where class_id = p_class_id and phone = v_phone) then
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
