-- Private portal storage. Test and production rosters are separate rows.
begin;
create table if not exists public.portal_tutoring_workspaces (
  environment text not null check(environment in ('test','production')),
  organization text not null check(organization='wayman'),
  school_year text not null check(school_year ~ '^20[0-9]{2}-20[0-9]{2}$'),
  data jsonb not null check(jsonb_typeof(data)='object' and data->>'version'='1' and
    jsonb_typeof(data->'students')='array' and jsonb_typeof(data->'enrollments')='array' and
    octet_length(data::text)<=600000),
  revision bigint not null default 1 check(revision>0),
  updated_at timestamptz not null default now(),
  updated_by text not null default 'Roster import',
  primary key(environment,organization,school_year)
);
alter table public.portal_tutoring_workspaces enable row level security;
revoke all privileges on public.portal_tutoring_workspaces from public,anon,authenticated;
grant select,insert,update on public.portal_tutoring_workspaces to service_role;
comment on table public.portal_tutoring_workspaces is 'Private, school-year-scoped tutoring roster. Server-verified staff roles; revision-checked saves prevent lost updates. No student or anonymous access.';
commit;
