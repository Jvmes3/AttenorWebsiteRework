// Authored examples for dashboard review, separate from Ethan's question banks.
// Only explicitly marked test-store records may be graded against these items.
const dataset = 'science-dashboard-example-2026-12';
const source = 'Synthetic dashboard review – December 2026';
const sets = [
  [
    ['Inquiry', 'Which tool measures the length of a leaf?', ['Thermometer', 'Ruler', 'Stopwatch', 'Balance'], 'B'],
    ['Matter', 'Which example is a liquid at room temperature?', ['Ice', 'Air', 'Water', 'Rock'], 'C'],
    ['Energy', 'Which object gives off its own light?', ['Mirror', 'Moon', 'Book', 'Sun'], 'D'],
    ['Life science', 'Which plant part usually takes in water from soil?', ['Flower', 'Roots', 'Fruit', 'Leaf'], 'B'],
    ['Earth science', 'What process changes liquid water into water vapor?', ['Freezing', 'Melting', 'Evaporation', 'Condensation'], 'C'],
    ['Forces', 'Which force pulls a dropped ball toward Earth?', ['Magnetism', 'Gravity', 'Friction', 'Electricity'], 'B'],
    ['Inquiry', 'Why should a scientist repeat a measurement?', ['To change the question', 'To avoid recording data', 'To check whether results are consistent', 'To remove all differences'], 'C'],
  ],
  [
    ['Inquiry', 'Which tool measures how long an event takes?', ['Ruler', 'Stopwatch', 'Balance', 'Measuring cup'], 'B'],
    ['Matter', 'What happens when liquid water freezes?', ['It becomes a gas', 'It disappears', 'It becomes a solid', 'It becomes light'], 'C'],
    ['Energy', 'Which material lets the most light pass through it?', ['Cardboard', 'Wood', 'Metal', 'Clear glass'], 'D'],
    ['Life science', 'Which plant part makes food using sunlight?', ['Root', 'Leaf', 'Seed coat', 'Stem bark'], 'B'],
    ['Earth science', 'Water vapor cools and forms tiny liquid drops. What is this called?', ['Melting', 'Freezing', 'Condensation', 'Evaporation'], 'C'],
    ['Forces', 'Which force slows a book sliding across a table?', ['Gravity alone', 'Friction', 'Light', 'Sound'], 'B'],
    ['Inquiry', 'In a fair plant-growth test, what should a scientist change?', ['Every growing condition', 'No conditions', 'One tested condition', 'The recorded results'], 'C'],
  ],
];
function bank(number) {
  return sets[number - 1]?.map(([domain, text, choices, answer], index) => ({
    id: `example-b${number}-q${index + 1}`, question_number: index + 1,
    question_text: text, standard_code: `Example ${index + 1}`, standard_domain: domain,
    ...Object.fromEntries(choices.map((choice, i) => [`choice_${'abcd'[i]}`, choice])), correct_answer: answer,
  })) || null;
}
function records(responses) { return responses.filter(entry => entry.payload?.practiceQuestionSet === dataset && entry.payload?.practiceSource === source); }
module.exports = { dataset, source, bank, records };
