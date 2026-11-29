-- Add Meta Conversions API fields to store_settings.
alter table public.store_settings add column if not exists meta_capi_access_token text;
alter table public.store_settings add column if not exists meta_test_event_code text;

comment on column public.store_settings.meta_capi_access_token is 'Meta Conversions API access token for server-side Purchase events.';
comment on column public.store_settings.meta_test_event_code is 'Optional Meta CAPI test_event_code for debugging server events.';
