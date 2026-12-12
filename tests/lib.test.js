const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/Lib.js');

test('BMR matches Mifflin-St Jeor', () => {
  assert.strictEqual(L.calcBMR({ sex: 'male', weightKg: 80, heightCm: 178, age: 30 }), 1767.5);
  assert.strictEqual(L.calcBMR({ sex: 'female', weightKg: 60, heightCm: 165, age: 30 }), 1320.25);
});

test('worked example from the plan: man 30, 80 kg, 178 cm, moderate, lose', () => {
  const t = L.calcTargets({ sex: 'male', age: 30, weightKg: 80, heightCm: 178, activity: 'moderate', goal: 'lose', rate: 500 });
  assert.ok(t.ok);
  assert.strictEqual(t.bmr, 1768);
  assert.strictEqual(t.tdee, 2740);
  assert.strictEqual(t.kcal, 2240);
  assert.strictEqual(t.protein, 160);
  assert.strictEqual(t.fat, 75);
  assert.ok(Math.abs(t.carbs - 232) <= 2);
  assert.strictEqual(t.fiber, 31);
  assert.strictEqual(t.waterMl, 2500);
});

test('deficit clamps to 300-750 and never below BMR', () => {
  const big = L.calcTargets({ sex: 'female', age: 40, weightKg: 55, heightCm: 158, activity: 'sedentary', goal: 'lose', rate: 2000 });
  assert.ok(big.kcal >= big.bmr);
  assert.ok(big.warnings.length >= 1);
  const t = L.calcTargets({ sex: 'male', age: 30, weightKg: 80, heightCm: 178, activity: 'moderate', goal: 'lose', rate: 100 });
  assert.strictEqual(t.kcal, 2740 - 300);
});

test('gain and maintain protein rules', () => {
  const g = L.calcTargets({ sex: 'male', age: 30, weightKg: 70, heightCm: 175, activity: 'active', goal: 'gain', rate: 300 });
  assert.strictEqual(g.protein, 126);
  const m = L.calcTargets({ sex: 'female', age: 50, weightKg: 60, heightCm: 160, activity: 'sedentary', goal: 'maintain' });
  assert.strictEqual(m.protein, 60);
  const old = L.calcTargets({ sex: 'female', age: 70, weightKg: 60, heightCm: 160, activity: 'sedentary', goal: 'maintain' });
  assert.strictEqual(old.protein, 72);
});

test('blocked cases compute no targets', () => {
  assert.strictEqual(L.calcTargets({ sex: 'male', age: 16, weightKg: 60, heightCm: 170 }).ok, false);
  assert.strictEqual(L.calcTargets({ sex: 'female', age: 30, weightKg: 60, heightCm: 165, pregnant: true }).ok, false);
  assert.strictEqual(L.calcTargets({}).reason, 'missing');
});

test('manual overrides win', () => {
  const t = L.calcTargets({ sex: 'male', age: 30, weightKg: 80, heightCm: 178, activity: 'moderate', goal: 'lose', overrides: { kcal: 2000, protein: 150 } });
  assert.strictEqual(t.kcal, 2000);
  assert.strictEqual(t.protein, 150);
});

test('nutrients and sums', () => {
  const egg = { kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0 };
  const n = L.nutrientsFor(egg, 110);
  assert.strictEqual(n.kcal, 157);
  assert.strictEqual(n.protein, 13.9);
  const s = L.sumEntries([n, n]);
  assert.strictEqual(s.kcal, 314);
  assert.strictEqual(s.protein, 27.8);
});

test('dates and weeks', () => {
  assert.strictEqual(L.addDays('2026-12-31', 1), '2027-01-01');
  const w = L.weekDates('2026-12-12', 0); // Saturday
  assert.strictEqual(w[0], '2026-12-06');
  assert.strictEqual(w[6], '2026-12-12');
  assert.strictEqual(L.weekStartOf('2026-12-06', 0), '2026-12-06');
});

test('Hebrew search: finals, quotes, ranking', () => {
  const foods = [
    { id: '1', name: 'קוטג\' 5%', curated: true },
    { id: '2', name: 'גבינת קוטג\' 9% שומן, תנובה' },
    { id: '3', name: 'לחם מלא', curated: true },
    { id: '4', name: 'לחם מחיטה מלאה, ברמן' },
    { id: '5', name: 'חומוס (סלט)', curated: true }
  ];
  assert.strictEqual(L.searchFoods(foods, 'קוטג')[0].id, '1');
  assert.deepStrictEqual(L.searchFoods(foods, 'לחם מלא').map(f => f.id).slice(0, 1), ['3']);
  assert.strictEqual(L.searchFoods(foods, 'מלאה')[0].id, '4');
  assert.strictEqual(L.normalizeHe('Ok חלב'), 'ok חלב');
  assert.strictEqual(L.normalizeHe('גבינה ״לבנה״'), 'גבינה לבנה');
  assert.strictEqual(L.normalizeHe('תפוחים'), 'תפוחימ');
  assert.strictEqual(L.searchFoods(foods, '', ['5', '3']).map(f => f.id).join(), '5,3');
});

test('parseFoods', () => {
  const f = L.parseFoods('1561|ביצה|143|12.6|0.7|9.5|0|ביצה|55|חלבון|1\n99|משהו|10|1|1|1|0||||0');
  assert.strictEqual(f.length, 2);
  assert.strictEqual(f[0].unitG, 55);
  assert.strictEqual(f[0].curated, true);
  assert.strictEqual(f[1].curated, false);
});

test('weight trend advice', () => {
  const w = [];
  for (let i = 0; i < 21; i++) w.push({ date: L.addDays('2026-11-20', i), kg: 90 - i * 0.2 });
  const t = L.weightTrend(w, 'lose');
  assert.ok(t.weeklyChange < -1);
  assert.strictEqual(t.advice.level, 'warn');
  const flat = [];
  for (let i = 0; i < 21; i++) flat.push({ date: L.addDays('2026-11-20', i), kg: 80 });
  assert.strictEqual(L.weightTrend(flat, 'lose').advice.kcalDelta, -150);
  assert.strictEqual(L.weightTrend([], 'lose').count, 0);
});

test('coach tips are rule-based and suggest protein foods', () => {
  const targets = L.calcTargets({ sex: 'male', age: 30, weightKg: 80, heightCm: 178, activity: 'moderate', goal: 'lose' });
  const foods = [
    { id: '494', name: 'קוטג\' 5%', kcal: 95, protein: 11, carbs: 3, fat: 5, fiber: 0, unit: 'גביע', unitG: 250, cat: 'מוצרי חלב', curated: true },
    { id: '8803', name: 'חזה עוף', kcal: 120, protein: 22.5, carbs: 0, fat: 2, fiber: 0, unit: '100 גרם', unitG: 100, cat: 'חלבון', curated: true },
    { id: '3225', name: 'בננה', kcal: 89, protein: 1.1, carbs: 23, fat: 0.3, fiber: 2.6, unit: 'בננה', unitG: 120, cat: 'פירות', curated: true }
  ];
  const entries = [{ meal: 'breakfast', kcal: 400, protein: 10, carbs: 60, fat: 10, fiber: 3 }];
  const tips = L.coachTips({ targets, entries, hour: 15, foods, waterMl: 500, date: '2026-12-12' });
  const p = tips.find(t => t.nutrient === 'protein');
  assert.ok(p);
  assert.strictEqual(p.picks[0].id, '8803');
  assert.ok(tips.some(t => t.text.includes('בוקר')));
  assert.ok(tips.some(t => t.level === 'tip'));
  const blocked = L.coachTips({ targets: L.calcTargets({ age: 15, weightKg: 50, heightCm: 160 }) });
  assert.strictEqual(blocked.length, 1);
});

test('week summary', () => {
  const targets = { ok: true, protein: 100 };
  const dates = L.weekDates('2026-12-12');
  const s = L.weekSummary({ [dates[0]]: [{ kcal: 2000, protein: 120 }], [dates[1]]: [{ kcal: 1800, protein: 80 }] }, dates, targets);
  assert.strictEqual(s.loggedDays, 2);
  assert.strictEqual(s.avg.kcal, 1900);
  assert.strictEqual(s.proteinDays, 1);
});

test('email helpers', () => {
  assert.ok(L.isValidEmail('a@b.co'));
  assert.ok(!L.isValidEmail('a@b'));
  assert.strictEqual(L.normEmail(' A@B.com '), 'a@b.com');
});
