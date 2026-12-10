-- Pay online for a live class seat.
-- Students log in first. A paid class's seat is given only after the
-- WaafiPay charge is approved (done server-side by the pay-live-class edge
-- function). While the charge waits on the student's phone the seat is held
-- as 'pending' for 10 minutes, so two people can't pay for the last seat.
-- Free classes (no price) and the waiting list stay free.

-- ── Registrations: who paid, how much ──────────────────────────────
alter table public.live_registrations
  add column user_id uuid references auth.users (id) on delete set null,
  add column amount numeric(10,2),
  add column currency text,
  add column payment_channel text check (payment_channel in ('EVC', 'ZAAD', 'SAHAL')),
  add column payment_reference text;

alter table public.live_registrations alter column city drop not null;
alter table public.live_registrations alter column city set default '';

alter table public.live_registrations drop constraint live_registrations_status_check;
alter table public.live_registrations
  add constraint live_registrations_status_check
  check (status in ('pending', 'new', 'contacted', 'paid', 'cancelled'));

create unique index live_registrations_class_user_key
  on public.live_registrations (class_id, user_id) where user_id is not null;

-- ── Meet links: only the admin and students with a seat can see them ─
create table public.live_class_links (
  class_id uuid primary key references public.live_classes (id) on delete cascade,
  meet_link text not null default '' check (char_length(meet_link) <= 300),
  updated_at timestamptz not null default now()
);
alter table public.live_class_links enable row level security;
create policy "admin manages meet links" on public.live_class_links
  for all using (public.is_admin()) with check (public.is_admin());

-- ── Seats: a fresh pending payment holds its seat ──────────────────
create or replace function public.live_seat_counts(r public.live_registrations)
returns boolean
language sql
stable
set search_path = public
as $$
  select not r.on_waitlist
     and (r.status in ('new', 'contacted', 'paid')
          or (r.status = 'pending' and r.created_at > now() - interval '10 minutes'));
$$;
revoke execute on function public.live_seat_counts(public.live_registrations) from public, anon, authenticated;

create or replace function public.live_class_seats()
returns table (class_id uuid, taken integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.id,
         count(r.id) filter (where public.live_seat_counts(r))::integer
  from public.live_classes c
  left join public.live_registrations r on r.class_id = c.id
  where c.is_published
  group by c.id;
$$;

-- ── Free sign-up: free classes and the waiting list ────────────────
-- The old 6-argument version (no login) stays until the new site is live;
-- 20261210000023 removes it.

create or replace function public.register_for_live_class(
  p_class_id uuid,
  p_phone text,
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
  v_user uuid := auth.uid();
  v_phone text := public.normalize_live_phone(p_phone);
  v_name text;
  taken integer;
  recent integer;
  waitlist boolean;
begin
  if v_user is null then
    raise exception 'Fadlan gal akoonkaaga marka hore.';
  end if;

  select * into cls from public.live_classes
  where id = p_class_id and is_published
  for update;
  if not found then
    raise exception 'Fasalkan lama helin.';
  end if;
  if not cls.registration_open then
    raise exception 'Diiwaangelinta fasalkan waa xiran tahay.';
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

  if exists (select 1 from public.live_registrations
             where class_id = p_class_id and status <> 'cancelled'
               and (user_id = v_user or phone = v_phone)) then
    raise exception 'Horay ayaad isugu diiwaangelisay fasalkan.';
  end if;

  select count(*) into recent from public.live_registrations
  where created_at > now() - interval '1 hour';
  if recent >= 60 then
    raise exception 'Dad badan ayaa hadda is diiwaangelinaya. Fadlan wax yar kadib isku day.';
  end if;

  select count(*) into taken from public.live_registrations r
  where r.class_id = p_class_id and public.live_seat_counts(r);
  waitlist := taken >= cls.seats;

  -- A paid class with free seats needs a payment, not a free sign-up.
  if not waitlist and coalesce(cls.price, 0) > 0 then
    raise exception 'Fasalkan lacag ayaa laga bixiyaa. Fadlan ku bixi taleefankaaga.';
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Arday') into v_name
  from public.profiles where id = v_user;

  -- A cancelled row from before is replaced.
  delete from public.live_registrations
  where class_id = p_class_id and status = 'cancelled' and (user_id = v_user or phone = v_phone);

  insert into public.live_registrations
    (class_id, user_id, name, phone, city, level, preferred_time, on_waitlist)
  values
    (p_class_id, v_user, left(coalesce(v_name, 'Arday'), 80), v_phone, '', p_level, p_preferred_time, waitlist);

  return case when waitlist then 'waitlist' else 'registered' end;
end;
$$;

revoke execute on function public.register_for_live_class(uuid, text, text, text) from public, anon;
grant execute on function public.register_for_live_class(uuid, text, text, text) to authenticated;

-- ── Paid seat: hold, then confirm or release (edge function only) ──
-- Returns the pending registration and the price, or raises a Somali
-- message the page shows as it is. 'FULL' means: offer the waiting list.
create or replace function public.reserve_live_seat(
  p_user uuid,
  p_class_id uuid,
  p_phone text,
  p_level text,
  p_preferred_time text,
  p_channel text
)
returns table (registration_id uuid, amount numeric, currency text, title text)
language plpgsql
security definer
set search_path = public
as $$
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
  if found and existing.status = 'pending' then
    raise exception 'Lacag bixin ayaa socota. Fadlan ansixi codsiga taleefankaaga, ama 10 daqiiqo kadib isku day.';
  end if;
  if found and existing.status <> 'cancelled' and not existing.on_waitlist then
    raise exception 'Horay ayaad kursi ugu haysatay fasalkan.';
  end if;

  select count(*) into taken from public.live_registrations r
  where r.class_id = p_class_id and public.live_seat_counts(r);
  if taken >= cls.seats then
    raise exception 'FULL';
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Arday') into v_name
  from public.profiles where id = p_user;

  -- Waiting-list or cancelled rows of this student (or this WhatsApp number) make way.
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
$$;

revoke execute on function public.reserve_live_seat(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.reserve_live_seat(uuid, uuid, text, text, text, text) to service_role;

-- ── The student's own classes, with the Meet link once they have a seat ─
create or replace function public.my_live_classes()
returns table (class_id uuid, on_waitlist boolean, status text, meet_link text)
language sql
stable
security definer
set search_path = public
as $$
  select r.class_id, r.on_waitlist, r.status,
         case when not r.on_waitlist and r.status in ('new', 'contacted', 'paid')
              then nullif(l.meet_link, '') end
  from public.live_registrations r
  join public.live_classes c on c.id = r.class_id
  left join public.live_class_links l on l.class_id = r.class_id
  where r.user_id = auth.uid() and r.status <> 'cancelled';
$$;

revoke execute on function public.my_live_classes() from public, anon;
grant execute on function public.my_live_classes() to authenticated;
