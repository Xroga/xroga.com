-- More ways of signing in to a person's own API (RFC-005): a user name and password, a signed statement, signed requests, and a
-- sign-in in the browser; and a mailbox (IMAP and SMTP) as one more kind. Additive: rows and code from before keep working, and code from before never reads the new columns.
alter table public.custom_api_connections drop constraint if exists custom_api_connections_auth_style_check;
alter table public.custom_api_connections add constraint custom_api_connections_auth_style_check
  check (auth_style in ('bearer','header','query','basic','oauth2','none','password','jwt','aws','oauth1','signature','browser','mailbox'));

-- True while the person still has to sign in, or has to sign in again, at the service itself.
alter table public.custom_api_connections add column if not exists needs_sign_in boolean not null default false;
-- Rises each time the sealed tokens of a browser sign-in are replaced, so that of two at the same moment only one is kept.
alter table public.custom_api_connections add column if not exists sign_in_revision integer not null default 0 check (sign_in_revision >= 0);
