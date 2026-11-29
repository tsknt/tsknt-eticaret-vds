-- Email provider settings on store_settings.
alter table public.store_settings
  add column if not exists email_provider text default 'smtp',
  add column if not exists smtp_host text,
  add column if not exists smtp_port integer,
  add column if not exists smtp_secure boolean default true,
  add column if not exists smtp_user text,
  add column if not exists smtp_pass text,
  add column if not exists email_from_name text,
  add column if not exists email_from_address text,
  add column if not exists marketing_from_address text,
  add column if not exists resend_api_key text;

alter table public.store_settings drop constraint if exists store_settings_email_provider_check;
alter table public.store_settings add constraint store_settings_email_provider_check
  check (email_provider in ('brevo', 'ses', 'smtp', 'resend'));

comment on column public.store_settings.email_provider is 'Active email provider: brevo, ses, smtp, resend.';
comment on column public.store_settings.smtp_pass is 'SMTP password or API key; server-only.';
comment on column public.store_settings.resend_api_key is 'Resend API key; server-only.';

-- Email send logs.
create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  template text not null,
  to_address text not null,
  subject text not null,
  status text not null default 'pending',
  provider text,
  error_message text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  constraint email_logs_status_check check (status in ('pending', 'sent', 'failed'))
);

comment on table public.email_logs is 'Outbound email delivery log for order, shipping and marketing notifications.';

-- Enable RLS and allow only admins/service role to read/write.
alter table public.email_logs enable row level security;

drop policy if exists "Admins can manage email logs" on public.email_logs;
create policy "Admins can manage email logs"
  on public.email_logs
  for all
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
