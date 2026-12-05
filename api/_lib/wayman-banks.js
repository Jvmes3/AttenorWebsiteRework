// Public benchmark numbers are independent of Ethan's generated assessment IDs.
const BANKS = Object.freeze([
  Object.freeze({ benchmark: 1, assessmentId: 1, table: 'wayman_bench_1' }),
  Object.freeze({ benchmark: 2, assessmentId: 3, table: 'wayman_bench_2' }),
]);
function source(number) {
  if (!Number.isInteger(number) || number < 1 || number > 22) throw new Error('Choose a valid Wayman benchmark.');
  return BANKS.find(bank => bank.benchmark === number) || { benchmark: number, assessmentId: number, table: 'wayman_questions' };
}
module.exports = { BANKS, source };
