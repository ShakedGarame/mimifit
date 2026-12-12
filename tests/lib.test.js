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

// ---- v1.3 ----
const F = (id, name, kcal, protein, carbs, fat, extra) => Object.assign({ id, name, kcal, protein, carbs, fat, fiber: 0 }, extra || {});

test('exclusions: presets match by word, not by accident', () => {
  const dairy = L.makeExcluder({ presets: ['dairy'] });
  assert.ok(dairy(F(1, "קוטג' 5%", 95, 11, 3, 5)));
  assert.ok(dairy(F(2, 'חלב 3%', 60, 3, 5, 3)));
  assert.ok(!dairy(F(3, 'אורז לבן, מבושל', 130, 2.7, 28, 0.3)));
  assert.ok(!dairy(F(4, 'ביצה, חלבון', 52, 11, 0.7, 0.2)));
  assert.ok(!dairy(F(5, 'עוגת שוקולד פרווה', 400, 5, 50, 20)));
  const soy = L.makeExcluder({ presets: ['soy'] });
  assert.ok(soy(F(6, 'טופו קשה', 140, 15, 3, 8)));
  assert.ok(!soy(F(7, 'חזה עוף בשמן סויה', 180, 30, 0, 6)));
  const fish = L.makeExcluder({ presets: ['fish'] });
  assert.ok(fish(F(8, 'דג דניס בגריל', 150, 24, 0, 6)));
  assert.ok(!fish(F(9, 'דגני בוקר', 380, 7, 80, 2)));
  const gluten = L.makeExcluder({ presets: ['gluten'] });
  assert.ok(gluten(F(10, 'לחם מלא', 230, 10, 40, 3)));
  assert.ok(!gluten(F(11, 'לחם ללא גלוטן', 250, 3, 45, 5)));
});

test('exclusions: own words match anywhere, empty list excludes nothing', () => {
  const ex = L.makeExcluder({ words: ['פטריות', ' '] });
  assert.ok(ex(F(1, 'סלט פטריות טריות', 30, 3, 3, 0)));
  assert.ok(!ex(F(2, 'סלט ירקות', 30, 1, 5, 0)));
  assert.ok(!L.makeExcluder({})(F(3, 'הכל', 1, 1, 1, 1)));
});

test('picks never offer excluded foods and put foods at home first', () => {
  const foods = [
    F('a', 'חזה עוף במחבת', 176, 33, 0, 3.7, { curated: true, unitG: 120, unit: 'נתח', cat: 'חלבון' }),
    F('b', "קוטג' 5%", 95, 11, 3, 5, { curated: true, unitG: 250, unit: 'גביע', cat: 'מוצרי חלב' }),
    F('c', 'טונה במים', 116, 26, 0, 1, { curated: false })
  ];
  const ex = L.makeExcluder({ presets: ['dairy'] });
  const picks = L.pickFoodsFor(foods, 'protein', 40, 800, 3, { isExcluded: ex, pantry: { c: 1 } });
  assert.deepStrictEqual(picks.map(p => p.id), ['c', 'a']);
  assert.strictEqual(picks[0].grams, 100);
  assert.ok(picks[0].home);
});

test('produce groups', () => {
  assert.strictEqual(L.produceGroup({ name: 'גזר, מבושל', kcal: 35 }), 'veg');
  assert.strictEqual(L.produceGroup({ name: 'בננה', kcal: 89 }), 'fruit');
  assert.strictEqual(L.produceGroup({ name: 'תפוח אדמה אפוי', kcal: 93 }), '');
  assert.strictEqual(L.produceGroup({ name: 'גבינה עם פלפלים', kcal: 100 }), '');
  assert.strictEqual(L.produceGroup({ name: 'מיץ תפוזים', kcal: 45 }), '');
  assert.strictEqual(L.produceGroup({ name: 'עגבנייה', kcal: 40, grams: 200 }), 'veg');
});

test('portions and the daily score', () => {
  const t = L.calcTargets({ sex: 'male', age: 30, weightKg: 80, heightCm: 178, activity: 'moderate', goal: 'lose', rate: 500 });
  const entries = [
    { meal: 'breakfast', name: 'חביתה', grams: 110, kcal: 180, protein: 16, carbs: 1, fat: 12, fiber: 0 },
    { meal: 'lunch', name: 'סלט ירקות', grams: 200, kcal: 40, protein: 2, carbs: 8, fat: 0, fiber: 3 },
    { meal: 'lunch', name: 'בננה', grams: 150, kcal: 133, protein: 1.6, carbs: 34, fat: 0.5, fiber: 4 }
  ];
  const por = L.portionsFor(entries, t, 1000, {});
  const get = k => por.find(p => p.key === k);
  assert.strictEqual(get('veg').have, 2);
  assert.strictEqual(get('fruit').have, 1);
  assert.strictEqual(get('cups').have, 4);
  assert.strictEqual(get('cups').goal, 10);
  assert.strictEqual(get('protein').goal, 8);
  const sc = L.dayScore({ targets: t, entries, waterMl: 1000, portions: por, workoutDone: false, plannedWorkout: { type: 'rest' } });
  assert.ok(sc.score > 0 && sc.score < 60, String(sc.score));
  assert.strictEqual(sc.parts.reduce((a, p) => a + p.max, 0), 100);
  const over = L.dayScore({ targets: t, entries: [{ meal: 'lunch', kcal: t.kcal * 1.5, protein: 0 }], waterMl: 0, portions: [] });
  assert.strictEqual(over.parts[0].got, 0);
});

test('motivation line changes by day and is our own text', () => {
  assert.notStrictEqual(L.motivationFor('2026-12-12'), L.motivationFor('2026-12-13'));
  assert.ok(L.MOTIVATION.length >= 30);
});

test('pantry meals fit the calories and protein left', () => {
  const foods = [
    F('chk', 'חזה עוף במחבת', 176, 33, 0, 3.7),
    F('rice', 'אורז לבן, מבושל', 130, 2.7, 28, 0.3),
    F('cuc', 'מלפפון', 15, 0.7, 3, 0.1),
    F('egg', 'ביצה קשה', 155, 13, 1, 11),
    F('milk', 'חלב 3%', 60, 3.2, 4.7, 3)
  ];
  const r = L.pantryMeals({ foods, pantryIds: ['chk', 'rice', 'cuc', 'egg', 'milk'], isExcluded: L.makeExcluder({ presets: ['dairy'] }), kcalLeft: 1200, proteinLeft: 80, mealsLeft: 2, n: 3 });
  assert.ok(r.ok);
  assert.strictEqual(r.options.length, 2); // chicken and egg as mains; milk is excluded
  r.options.forEach(o => {
    assert.ok(o.totals.kcal <= r.budget * 1.02, o.totals.kcal + ' > ' + r.budget);
    assert.ok(o.items.every(i => i.id !== 'milk'));
  });
  assert.ok(r.options[0].totals.protein >= 30);
  assert.strictEqual(L.pantryMeals({ foods, pantryIds: [], kcalLeft: 800 }).reason, 'empty');
  assert.strictEqual(L.pantryMeals({ foods, pantryIds: ['chk'], kcalLeft: 50 }).reason, 'no_kcal');
});

test('compose a meal per slot from what is at home', () => {
  const foods = [
    F('chk', 'חזה עוף במחבת', 176, 33, 0, 3.7),
    F('rice', 'אורז לבן, מבושל', 130, 2.7, 28, 0.3),
    F('bread', 'לחם מלא', 250, 9, 45, 3),
    F('cuc', 'מלפפון', 15, 0.7, 3, 0.1),
    F('egg', 'ביצה קשה', 155, 13, 1, 11),
    F('yog', 'יוגורט 3%', 60, 3.5, 4.7, 3),
    F('apple', 'תפוח עץ', 52, 0.3, 14, 0.2),
    F('oil', 'שמן זית', 884, 0, 0, 100)
  ];
  const ids = foods.map(f => f.id);
  const t = { kcal: 2000, protein: 140 };
  const b = L.mealBudget({ targets: t, items: [], meal: 'lunch' });
  assert.strictEqual(b.kcal, 700); // 35% of the day when nothing is eaten
  const b2 = L.mealBudget({ targets: t, items: [{ meal: 'breakfast', kcal: 500, protein: 30 }, { meal: 'lunch', kcal: 700, protein: 40 }], meal: 'dinner' });
  assert.ok(b2.kcal > 550 && b2.kcal <= 900, String(b2.kcal)); // dinner + snack share the 800 left
  const r = L.composeMeal({ foods, pantryIds: ids, meal: 'lunch', kcal: b.kcal, protein: b.protein, seed: 0 });
  assert.ok(r.ok);
  assert.ok(r.totals.kcal <= b.kcal * 1.08 && r.totals.kcal >= b.kcal * 0.6, String(r.totals.kcal));
  assert.strictEqual(r.items[0].id, 'chk'); // lunch puts chicken before eggs
  assert.ok(r.items.some(i => i.id === 'rice'));
  const br = L.composeMeal({ foods, pantryIds: ids, meal: 'breakfast', kcal: 500, protein: 35, seed: 0 });
  assert.ok(['egg', 'yog'].indexOf(br.items[0].id) >= 0, br.items[0].id);
  assert.ok(br.items.some(i => i.id === 'bread'));
  const other = L.composeMeal({ foods, pantryIds: ids, meal: 'lunch', kcal: 700, protein: 45, seed: 1 });
  assert.notDeepStrictEqual(other.items.map(i => i.id), r.items.map(i => i.id));
  const sn = L.composeMeal({ foods, pantryIds: ids, meal: 'snack', kcal: 200, protein: 10, seed: 0 });
  assert.ok(sn.ok && sn.totals.kcal <= 216);
  const noDairy = L.composeMeal({ foods, pantryIds: ['yog'], isExcluded: L.makeExcluder({ presets: ['dairy'] }), meal: 'snack', kcal: 200 });
  assert.strictEqual(noDairy.reason, 'all_excluded');
  assert.strictEqual(L.composeMeal({ foods, pantryIds: [], meal: 'lunch', kcal: 600 }).reason, 'empty');
  assert.strictEqual(L.composeMeal({ foods, pantryIds: ids, meal: 'lunch', kcal: 40 }).reason, 'no_kcal');
});

test('plan vs actual: only days up to today count, eaten items are done', () => {
  const dates = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  const planned = [
    { date: '2026-12-10', status: 'eaten', kcal: 400 },
    { date: '2026-12-11', status: '', kcal: 300 },
    { date: '2026-12-12', status: 'eaten', kcal: 500 },
    { date: '2026-12-13', status: '', kcal: 700 },
    { date: '2026-12-01', status: 'eaten', kcal: 100 }
  ];
  const p = L.planProgress(planned, dates, '2026-12-12');
  assert.deepStrictEqual([p.total, p.done, p.pct, p.kcalPlanned, p.kcalDone], [3, 2, 67, 1200, 900]);
  assert.strictEqual(L.pendingPlanned(planned, '2026-12-13').length, 1);
  assert.strictEqual(L.pendingPlanned(planned, '2026-12-12').length, 0);
  assert.deepStrictEqual(L.planProgress([], dates, '2026-12-12').pct, 0);
});
