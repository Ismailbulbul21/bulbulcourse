-- Free live lessons for a big audience: a public page per lesson (/cashar/<id>),
-- sign-up with name + WhatsApp number and no account, then the WhatsApp group link.
create table public.free_lessons (
  id text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 600),
  starts_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 300),
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index free_lessons_starts on public.free_lessons (starts_at desc);
alter table public.free_lessons enable row level security;
create policy free_lessons_read on public.free_lessons for select using (true);
create policy free_lessons_admin_delete on public.free_lessons for delete using (public.is_admin());

-- Only the admin reads this table; students get the links from join_free_lesson.
create table public.free_lesson_links (
  lesson_id text primary key references public.free_lessons(id) on delete cascade,
  whatsapp_link text not null check (whatsapp_link ~ '^https://(chat\.whatsapp\.com|(www\.)?whatsapp\.com)/\S+$' and char_length(whatsapp_link) <= 300),
  lesson_link text not null default '' check (lesson_link ~ '^(https://\S+)?$' and char_length(lesson_link) <= 300)
);
alter table public.free_lesson_links enable row level security;
create policy free_lesson_links_admin on public.free_lesson_links for select using (public.is_admin());

create table public.free_lesson_signups (
  id uuid primary key default gen_random_uuid(),
  lesson_id text not null references public.free_lessons(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  created_at timestamptz not null default now(),
  unique (lesson_id, phone)
);
create index free_lesson_signups_recent on public.free_lesson_signups (lesson_id, created_at desc);
alter table public.free_lesson_signups enable row level security;
create policy free_lesson_signups_admin_read on public.free_lesson_signups for select using (public.is_admin());
create policy free_lesson_signups_admin_delete on public.free_lesson_signups for delete using (public.is_admin());

revoke all on public.free_lessons, public.free_lesson_links, public.free_lesson_signups from anon, authenticated;
grant select on public.free_lessons to anon, authenticated;
grant delete on public.free_lessons to authenticated;
grant select on public.free_lesson_links to authenticated;
grant select, delete on public.free_lesson_signups to authenticated;

-- Sign up (or come back with the same number) and get the links.
create function public.join_free_lesson(p_lesson text, p_name text, p_phone text)
returns table(whatsapp_link text, lesson_link text)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare
  l public.free_lessons%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_phone text := public.normalize_live_phone(p_phone);
begin
  select * into l from public.free_lessons where id = p_lesson;
  if not found then
    raise exception 'Casharkan lama helin.';
  end if;
  if v_phone is null or v_phone !~ '^[0-9]{7,15}$' then
    raise exception 'Fadlan si sax ah u qor lambarkaaga WhatsApp.';
  end if;
  if not exists (select 1 from public.free_lesson_signups where lesson_id = l.id and phone = v_phone) then
    if not l.is_open or now() > l.starts_at + make_interval(mins => l.duration_minutes) then
      raise exception 'Diiwaangelinta casharkan way xiran tahay.';
    end if;
    if char_length(v_name) not between 2 and 80 then
      raise exception 'Fadlan qor magacaaga.';
    end if;
    -- Stops a script from filling the list.
    if (select count(*) from public.free_lesson_signups
        where lesson_id = l.id and created_at > now() - interval '10 minutes') >= 300 then
      raise exception 'Dad badan ayaa hadda is diiwaangelinaya. Fadlan wax yar kadib isku day.';
    end if;
    insert into public.free_lesson_signups (lesson_id, name, phone)
    values (l.id, v_name, v_phone)
    on conflict (lesson_id, phone) do nothing;
  end if;
  return query select k.whatsapp_link, k.lesson_link from public.free_lesson_links k where k.lesson_id = l.id;
end;
$$;

-- Admin: create (p_id null) or change a lesson together with its links.
create function public.save_free_lesson(
  p_id text, p_title text, p_description text, p_starts_at timestamptz,
  p_duration integer, p_is_open boolean, p_whatsapp text, p_lesson_link text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  v_id text := p_id;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;
  if v_id is null then
    insert into public.free_lessons (title, description, starts_at, duration_minutes, is_open)
    values (btrim(p_title), btrim(coalesce(p_description, '')), p_starts_at, p_duration, p_is_open)
    returning id into v_id;
  else
    update public.free_lessons
    set title = btrim(p_title), description = btrim(coalesce(p_description, '')), starts_at = p_starts_at,
        duration_minutes = p_duration, is_open = p_is_open, updated_at = now()
    where id = v_id;
    if not found then
      raise exception 'This lesson no longer exists.';
    end if;
  end if;
  insert into public.free_lesson_links (lesson_id, whatsapp_link, lesson_link)
  values (v_id, btrim(p_whatsapp), btrim(coalesce(p_lesson_link, '')))
  on conflict (lesson_id) do update
    set whatsapp_link = excluded.whatsapp_link, lesson_link = excluded.lesson_link;
  return v_id;
end;
$$;

revoke execute on function public.join_free_lesson(text, text, text) from public;
grant execute on function public.join_free_lesson(text, text, text) to anon, authenticated;
revoke execute on function public.save_free_lesson(text, text, text, timestamptz, integer, boolean, text, text) from public, anon;
grant execute on function public.save_free_lesson(text, text, text, timestamptz, integer, boolean, text, text) to authenticated;
