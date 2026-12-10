-- Run after the pay-online site is deployed: remove the old no-login sign-up.
drop function if exists public.register_for_live_class(uuid, text, text, text, text, text);
