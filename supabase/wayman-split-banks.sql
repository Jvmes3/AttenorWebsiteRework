-- Apply before wayman-tracking.sql. No questions, answers, or attempts are changed.
-- A composite question index preserves referential integrity across separate banks.
begin;
lock table public.wayman_bench_1, public.wayman_bench_2,
  public.wayman_responses in share row exclusive mode;

create table if not exists public.wayman_question_index (
  assessment_id bigint not null references public.wayman_assessments(id),
  question_id bigint not null,
  bank text not null,
  primary key (assessment_id, question_id),
  check ((assessment_id = 1 and bank = 'wayman_bench_1') or
    (assessment_id = 3 and bank = 'wayman_bench_2'))
);
alter table public.wayman_question_index enable row level security;
revoke all privileges on public.wayman_question_index from public, anon, authenticated;
grant select, insert, update, delete on public.wayman_question_index to service_role;

insert into public.wayman_question_index (assessment_id, question_id, bank)
select assessment_id, id, 'wayman_bench_1' from public.wayman_bench_1
union all select assessment_id, id, 'wayman_bench_2' from public.wayman_bench_2
on conflict (assessment_id, question_id) do nothing;

create or replace function public.sync_wayman_question_index()
returns trigger language plpgsql security invoker set search_path = '' as $sync$
declare v_assessment bigint;
begin
  if tg_table_schema <> 'public' then raise exception 'Unexpected question bank.'; end if;
  v_assessment := case tg_table_name when 'wayman_bench_1' then 1 when 'wayman_bench_2' then 3 else null end;
  if v_assessment is null then raise exception 'Unexpected question bank.'; end if;
  if tg_op = 'TRUNCATE' then
    raise exception 'Use individual question deletes so saved-answer references remain protected.';
  end if;
  if tg_op <> 'DELETE' and new.assessment_id is distinct from v_assessment then
    raise exception 'Question assessment does not match its bank.';
  end if;
  if tg_op = 'UPDATE' and new.id = old.id and new.assessment_id = old.assessment_id then return new; end if;
  if tg_op in ('DELETE', 'UPDATE') then
    delete from public.wayman_question_index where assessment_id = old.assessment_id and question_id = old.id;
  end if;
  if tg_op <> 'DELETE' then
    insert into public.wayman_question_index (assessment_id, question_id, bank)
      values (new.assessment_id, new.id, tg_table_name);
    return new;
  end if;
  return old;
end;
$sync$;
revoke all privileges on function public.sync_wayman_question_index() from public, anon, authenticated;
grant execute on function public.sync_wayman_question_index() to service_role;

drop trigger if exists wayman_question_index_sync on public.wayman_bench_1;
create trigger wayman_question_index_sync after insert or update of id, assessment_id or delete
  on public.wayman_bench_1 for each row execute function public.sync_wayman_question_index();
drop trigger if exists wayman_question_index_sync on public.wayman_bench_2;
create trigger wayman_question_index_sync after insert or update of id, assessment_id or delete
  on public.wayman_bench_2 for each row execute function public.sync_wayman_question_index();
drop trigger if exists wayman_question_index_truncate on public.wayman_bench_1;
create trigger wayman_question_index_truncate before truncate on public.wayman_bench_1
  for each statement execute function public.sync_wayman_question_index();
drop trigger if exists wayman_question_index_truncate on public.wayman_bench_2;
create trigger wayman_question_index_truncate before truncate on public.wayman_bench_2
  for each statement execute function public.sync_wayman_question_index();

-- Validate the replacement before removing the old bank-1-only foreign key.
do $constraint$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.wayman_responses'::regclass
    and conname='wayman_responses_assessment_question_fkey') then
    alter table public.wayman_responses add constraint wayman_responses_assessment_question_fkey
      foreign key (assessment_id, question_id)
      references public.wayman_question_index(assessment_id, question_id) not valid;
  end if;
end;
$constraint$;
alter table public.wayman_responses validate constraint wayman_responses_assessment_question_fkey;
alter table public.wayman_responses drop constraint if exists wayman_responses_question_id_fkey;
alter table public.wayman_bench_2 enable row level security;
commit;
