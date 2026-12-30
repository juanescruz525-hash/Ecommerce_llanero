-- Keep enum additions isolated so PostgreSQL commits new enum labels before use.
alter type public.payment_status add value if not exists 'pending';
alter type public.payment_status add value if not exists 'processing';
alter type public.payment_status add value if not exists 'approved';
alter type public.payment_status add value if not exists 'rejected';
alter type public.payment_status add value if not exists 'cancelled';
alter type public.payment_status add value if not exists 'expired';
alter type public.order_status add value if not exists 'pending_payment';
