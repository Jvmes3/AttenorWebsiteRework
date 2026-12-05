// Public benchmark numbers are independent of Ethan's generated assessment IDs.
const BANKS = Object.freeze([
  Object.freeze({ benchmark: 1, assessmentId: 1, table: 'wayman_bench_1' }),
  Object.freeze({ benchmark: 2, assessmentId: 3, table: 'wayman_bench_2' }),
]);
function source(number) {
  if (!Number.isInteger(number) || number < 1 || number > 22) throw new Error('Choose a valid Wayman benchmark.');
  const bank = BANKS.find(bank => bank.benchmark === number);
  if (!bank) {
    const error = new Error('This Wayman benchmark has not been connected yet.');
    error.status = 503;
    throw error;
  }
  return bank;
}
module.exports = { BANKS, source };
