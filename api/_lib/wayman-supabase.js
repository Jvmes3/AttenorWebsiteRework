// Ethan's project is isolated from the website's lead/portal database.
// Load the ESM entry point: Vercel's CommonJS loader cannot require jose's ESM.
let sdkPromise;
const { BANKS, source } = require('./wayman-banks');
function serverSdk() { return sdkPromise ||= import('@supabase/server/core'); }
const QUESTION_FIELDS = 'id,question_number,question_text,choice_a,choice_b,choice_c,choice_d,standard_code,standard_domain';
const SUBMISSION_FIELDS = 'assessment_id,score,total_questions,percent_correct,submitted_at,school_year';
const SUBMISSION_PAGE_SIZE = 500;
const MAX_SUBMISSIONS = 10000;
class WaymanConnectionError extends Error {
  constructor(message) { super(message); this.status = 503; }
}
function configured() {
  return !!(process.env.WAYMAN_SUPABASE_PUBLISHABLE_KEY || process.env.WAYMAN_SUPABASE_SECRET_KEY);
}
function connectionEnv() {
  let url;
  try { url = new URL(process.env.WAYMAN_SUPABASE_URL); } catch { throw new WaymanConnectionError('The Wayman project URL needs attention.'); }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co') || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) throw new WaymanConnectionError('The Wayman project URL needs attention.');
  const publishable = process.env.WAYMAN_SUPABASE_PUBLISHABLE_KEY || '';
  const secret = process.env.WAYMAN_SUPABASE_SECRET_KEY || '';
  if (publishable && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishable)) throw new WaymanConnectionError('The Wayman publishable key needs attention.');
  if (secret && !/^sb_secret_[A-Za-z0-9_-]+$/.test(secret)) throw new WaymanConnectionError('The Wayman secret key needs attention.');
  const jwks = process.env.WAYMAN_SUPABASE_JWKS_URL || `${url.origin}/auth/v1/.well-known/jwks.json`;
  if (jwks !== `${url.origin}/auth/v1/.well-known/jwks.json`) throw new WaymanConnectionError('The Wayman signing-key URL must belong to the Wayman project.');
  // Explicit empty key sets prevent inheritance of the other project's keys.
  return { url: url.origin, publishableKeys: publishable ? { default: publishable } : {}, secretKeys: secret ? { default: secret } : {}, jwks: new URL(jwks) };
}
async function questionClient() {
  const env = connectionEnv();
  // Private banks need no anonymous grants. Only the fixed safe projection below
  // reaches the student handler; answer keys are never selected or returned.
  if (env.secretKeys.default) {
    const { createAdminClient } = await serverSdk();
    return createAdminClient({ env });
  }
  if (!env.publishableKeys.default) throw new WaymanConnectionError('The Wayman publishable key is not configured.');
  const { createContextClient } = await serverSdk();
  return createContextClient({ env });
}
async function checked(query) {
  let result;
  try { result = await query.abortSignal(AbortSignal.timeout(12000)); }
  catch { throw new WaymanConnectionError('The Wayman database could not be reached. Please try again.'); }
  if (result.error) throw new WaymanConnectionError('The Wayman database connection or permissions need attention. Please check with your teacher.');
  return result.data;
}
async function questions(number) {
  const bank = source(number);
  return checked((await questionClient()).from(bank.table).select(QUESTION_FIELDS).eq('assessment_id', bank.assessmentId).order('question_number', { ascending: true }));
}
async function catalog() {
  const client = await questionClient();
  const lists = await Promise.all(BANKS.map(async bank => {
    const rows = await checked(client.from(bank.table).select('assessment_id').eq('assessment_id', bank.assessmentId).limit(101));
    if (!Array.isArray(rows) || rows.length > 100 || rows.some(row => Number(row.assessment_id) !== bank.assessmentId)) throw new WaymanConnectionError('The Wayman question bank could not be confirmed.');
    return rows.map(() => ({ assessment_id: bank.benchmark }));
  }));
  return lists.flat();
}
async function submissions(number, year) {
  if (!Number.isInteger(number) || number < 1 || number > 22) throw new WaymanConnectionError('Choose a valid Wayman benchmark.');
  if (typeof year !== 'string' || !/^20\d{2}-20\d{2}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1) throw new WaymanConnectionError('The Wayman school-year setting needs attention.');
  const env = connectionEnv();
  if (!env.secretKeys.default) throw new WaymanConnectionError('The Wayman server secret key is not configured. Benchmark results could not be confirmed.');
  // Called only after the portal verifies administrator or assigned Wayman
  // adult access. Never select student identity, teacher, or answer columns.
  const { createAdminClient } = await serverSdk();
  const client = createAdminClient({ env });
  const bank = source(number);
  const rows = [];
  for (let offset = 0; offset <= MAX_SUBMISSIONS; offset += SUBMISSION_PAGE_SIZE) {
    const size = offset === MAX_SUBMISSIONS ? 1 : SUBMISSION_PAGE_SIZE;
    const page = await checked(client.from('wayman_submissions').select(SUBMISSION_FIELDS)
      .eq('assessment_id', bank.assessmentId).eq('school_year', year)
      .order('submitted_at', { ascending: true }).order('id', { ascending: true })
      .range(offset, offset + size - 1));
    if (!Array.isArray(page) || page.length > size || page.some(row => !row || Number(row.assessment_id) !== bank.assessmentId || row.school_year !== year)) throw new WaymanConnectionError('The Wayman results response could not be confirmed.');
    rows.push(...page.map(row => ({ ...Object.fromEntries(SUBMISSION_FIELDS.split(',').map(field => [field, row[field]])), assessment_id: number })));
    if (rows.length > MAX_SUBMISSIONS) throw new WaymanConnectionError('This benchmark has more submissions than can be summarized at once. Please contact Attenor.');
    if (page.length < size) return rows;
  }
  return rows;
}
function submit(rpc, values) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(rpc || '')) throw new WaymanConnectionError('The Wayman save function needs attention.');
  const env = connectionEnv();
  if (!env.secretKeys.default) throw new WaymanConnectionError('The Wayman server secret key is not configured. Your answers have not been saved.');
  // Caller has already verified the signed benchmark attempt and complete answers.
  // The RPC must additionally validate membership, grade and save atomically.
  return serverSdk().then(({ createAdminClient }) => checked(createAdminClient({ env }).rpc(rpc, values)));
}
// Only administrator / assigned Wayman adult handlers may call this method.
// The public question endpoint continues to use questions(), never this projection.
async function details(number, year) {
  const bank = source(number), env = connectionEnv();
  if (!/^20\d{2}-20\d{2}$/.test(year) || Number(year.slice(5)) !== Number(year.slice(0, 4)) + 1 || !env.secretKeys.default) throw new WaymanConnectionError('The Wayman results connection needs attention.');
  const { createAdminClient } = await serverSdk();
  const client = createAdminClient({ env });
  const questions = await checked(client.from(bank.table).select(`${QUESTION_FIELDS},correct_answer`).eq('assessment_id', bank.assessmentId).order('question_number').limit(101));
  if (!Array.isArray(questions) || questions.length > 100) throw new WaymanConnectionError('The Wayman question bank could not be confirmed.');
  const attempts = [];
  for (let offset = 0; offset <= MAX_SUBMISSIONS; offset += SUBMISSION_PAGE_SIZE) {
    const page = await checked(client.from('wayman_submissions').select(`id,student_code,teacher_name,${SUBMISSION_FIELDS}`).eq('assessment_id', bank.assessmentId).eq('school_year', year).order('submitted_at').order('id').range(offset, offset + SUBMISSION_PAGE_SIZE - 1));
    if (!Array.isArray(page) || page.some(row => Number(row.assessment_id) !== bank.assessmentId || row.school_year !== year || typeof row.id !== 'string')) throw new WaymanConnectionError('The Wayman results response could not be confirmed.');
    attempts.push(...page);
    if (attempts.length > MAX_SUBMISSIONS) throw new WaymanConnectionError('This results view is too large. Contact Attenor for a narrower reporting period.');
    if (page.length < SUBMISSION_PAGE_SIZE) break;
  }
  const answers = [];
  for (let start = 0; start < attempts.length; start += 50) {
    const ids = attempts.slice(start, start + 50).map(row => row.id);
    for (let offset = 0; offset <= 5000; offset += 500) {
      const page = await checked(client.from('wayman_responses').select('submission_id,assessment_id,question_id,selected_answer,is_correct').eq('assessment_id', bank.assessmentId).in('submission_id', ids).order('id').range(offset, offset + 499));
      if (!Array.isArray(page) || page.some(row => Number(row.assessment_id) !== bank.assessmentId || !ids.includes(row.submission_id))) throw new WaymanConnectionError('The Wayman answer response could not be confirmed.');
      answers.push(...page);
      if (page.length < 500) break;
      if (offset === 5000) throw new WaymanConnectionError('The Wayman answer response exceeded its expected size.');
    }
  }
  return { questions, submissions: attempts, responses: answers };
}
async function gradingQuestions(number) {
  const bank = source(number), env = connectionEnv();
  if (!env.secretKeys.default) throw new WaymanConnectionError('The Wayman grading connection needs attention.');
  const { createAdminClient } = await serverSdk();
  const rows = await checked(createAdminClient({ env }).from(bank.table).select(`${QUESTION_FIELDS},correct_answer`).eq('assessment_id', bank.assessmentId).order('question_number').limit(101));
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new WaymanConnectionError('The Wayman question bank could not be confirmed.');
  return rows;
}
module.exports = { configured, connectionEnv, questions, catalog, submissions, submit, details, gradingQuestions };
