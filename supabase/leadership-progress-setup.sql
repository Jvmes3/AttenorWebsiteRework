-- Additive setup: existing responses, sessions, and production rows remain intact.
begin;
create table if not exists public.portal_leadership_drafts (
  environment text not null check (environment in ('test', 'production')),
  session_id text not null,
  owner_id text not null check (owner_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 102400),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (environment, session_id, owner_id),
  foreign key (environment, session_id) references public.portal_assessment_sessions(environment, id)
);
alter table public.portal_leadership_drafts enable row level security;
revoke all on public.portal_leadership_drafts from public, anon, authenticated;
grant select, insert, update on public.portal_leadership_drafts to service_role;
commit;
