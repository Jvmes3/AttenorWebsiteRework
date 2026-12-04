-- Keep existing records and access policies; support complete v2 workshop entries.
begin;

alter table public.portal_assessment_responses
  drop constraint if exists portal_assessment_responses_payload_check;

alter table public.portal_assessment_responses
  add constraint portal_assessment_responses_payload_check
  check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 102400);

commit;
