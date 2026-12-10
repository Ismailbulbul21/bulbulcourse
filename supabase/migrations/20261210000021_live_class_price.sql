-- Price for a live class (shown on its card). Null = not set yet.
alter table public.live_classes
  add column price numeric(10,2) check (price is null or price >= 0),
  add column currency text not null default 'USD';
