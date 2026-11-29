-- Add barcode_url to orders for Geliver shipping labels.
alter table public.orders add column if not exists barcode_url text;

comment on column public.orders.barcode_url is 'Shipping label/barcode PDF URL returned by Geliver.';
