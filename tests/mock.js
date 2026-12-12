// Fake google.script.run for dist/preview.html: keeps data in memory, starts with demo data.
(function () {
  var FOODS = __FOODS__;
  var today = (function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); })();
  function add(s, n) { var p = s.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2], 12); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var id = 0;
  function e(date, meal, time, foodId, name, grams, unit, k, p, c, f, fi) { return { id: 'm' + (++id), date: date, meal: meal, time: time, foodId: foodId, name: name, grams: grams, unit: unit, kcal: k, protein: p, carbs: c, fat: f, fiber: fi, createdAt: date + 'T' + time }; }
  var db = {
    profile: { name: 'שקד', sex: 'male', age: 33, weightKg: 84, heightCm: 178, activity: 'moderate', goal: 'lose', rate: 500, pregnant: false, waterGoalMl: '', mealTimes: { breakfast: '08:00', lunch: '13:00', dinner: '19:30', snack: '16:30' }, overrides: {}, fatPct: 30, weekStart: 0,
      excludes: { presets: ['seafood'], words: ['פטריות'] }, pantry: ['825', '2721', '9704', '1573', '494', '8348', '1298'] },
    plan: { '0': { breakfast: { time: '08:00', items: [{ foodId: '1573', name: 'חביתה בלי שמן', grams: 110, unit: 'חביתה (2 ביצים)', kcal: 178, protein: 15.6, carbs: 0.9, fat: 11.9, fiber: 0 }] } } },
    log: [
      e(today, 'breakfast', '08:10', '1573', 'חביתה בלי שמן', 110, 'חביתה (2 ביצים)', 178, 15.6, 0.9, 11.9, 0),
      e(today, 'breakfast', '08:10', '8348', 'לחם מלא', 60, 'פרוסה', 137, 6.3, 24, 1.8, 3.6),
      e(today, 'breakfast', '08:10', '9704', 'סלט ירקות בלי שמן', 200, 'קערה', 34, 1.6, 6, 0.4, 2.4),
      e(today, 'lunch', '13:20', '2721', 'אורז לבן, מבושל', 160, 'כוס', 208, 4.3, 44.5, 0.5, 0.6),
      e(today, 'lunch', '13:20', '825', 'חזה עוף במחבת, בלי שמן', 120, 'נתח', 211, 39.6, 0, 4.4, 0),
      e(add(today, -1), 'breakfast', '08:00', '494', 'קוטג\' 5%', 250, 'גביע', 238, 27.5, 7.5, 12.5, 0),
      e(add(today, -1), 'lunch', '13:00', '1955', 'פיתה', 90, 'פיתה', 218, 7.7, 44, 1.2, 2),
      e(add(today, -1), 'dinner', '19:30', '1298', 'סלמון אפוי בלי שמן', 150, 'נתח', 246, 39.8, 0, 8.6, 0)
    ],
    weights: [], water: [{ date: today, ml: 1000 }], foods: []
  };
  for (var i = 1; i < 7; i++) db.log.push(e(add(today, -i), 'dinner', '20:00', '2913', 'פיצה', 240, 'משולש', 754 + i * 40, 21, 90, 26, 4));
  for (var j = 21; j >= 0; j--) db.weights.push({ date: add(today, -j), kg: Math.round((86.2 - (21 - j) * 0.08 + (j % 3) * 0.15) * 10) / 10 });
  db.plan.workouts = { '0': { type: 'strength', time: '18:00', note: 'חזה וגב' }, '2': { type: 'cardio', time: '07:00', note: '5 ק״מ' }, '4': { type: 'strength', time: '18:00', note: 'רגליים' }, '6': { type: 'rest' } };
  db.workouts = [{ date: add(today, -1), type: 'walk' }, { date: add(today, -3), type: 'strength' }];
  var pe = function (d, meal, fid, name, g, unit, k, p, st) { var x = e(d, meal, '', fid, name, g, unit, k, p, 0, 0, 0); x.id = 'p' + d + meal + fid; x.status = st || ''; x.logId = ''; return x; };
  db.planned = [pe(today, 'dinner', '1298', 'סלמון אפוי בלי שמן', 150, 'נתח', 246, 39.8), pe(today, 'dinner', '2721', 'אורז לבן, מבושל', 160, 'כוס', 208, 4.3),
    pe(add(today, -1), 'breakfast', '494', 'קוטג\' 5%', 250, 'גביע', 238, 27.5, 'eaten'), pe(add(today, -1), 'lunch', '825', 'חזה עוף במחבת, בלי שמן', 120, 'נתח', 211, 39.6),
    pe(add(today, 1), 'lunch', '825', 'חזה עוף במחבת, בלי שמן', 150, 'נתח', 264, 49.5), pe(add(today, 1), 'breakfast', '494', 'קוטג\' 5%', 250, 'גביע', 238, 27.5)];
  db.notes = [{ date: today, text: 'אימון כוח בבוקר, 45 דקות. ישנתי 7 שעות.' }, { date: add(today, -2), text: 'יום עמוס, אכלתי מאוחר.' }];
  // A second demo user, so the owner's "view" button has someone to show.
  var other = {
    profile: { name: 'נועה', sex: 'female', age: 31, weightKg: 62, heightCm: 165, activity: 'light', goal: 'maintain', rate: 300, pregnant: false, waterGoalMl: '', mealTimes: {}, overrides: {}, fatPct: 30, weekStart: 0 },
    plan: {}, workouts: [{ date: today, type: 'walk' }], weights: [{ date: add(today, -7), kg: 62.4 }, { date: today, kg: 62.1 }], water: [{ date: today, ml: 1500 }],
    notes: [{ date: today, text: 'הליכה של שעה.' }],
    log: [e(today, 'breakfast', '07:45', '494', 'קוטג\' 5%', 250, 'גביע', 238, 27.5, 7.5, 12.5, 0), e(add(today, -1), 'lunch', '12:30', '825', 'חזה עוף במחבת, בלי שמן', 120, 'נתח', 211, 39.6, 0, 4.4, 0)]
  };
  var OTHER = 'wife@example.com';
  function who(as) { return as === OTHER ? other : db; }
  var api = {
    api_bootstrap: function (date, as) {
      var u = who(as);
      return { email: 'demo@example.com', viewing: as === OTHER ? OTHER : null, isOwner: true, appName: APP_NAME, version: APP_VERSION, today: today, users: ['demo@example.com', OTHER],
        userNames: { 'demo@example.com': 'שקד', 'wife@example.com': 'נועה' },
        profile: u.profile, plan: u.plan, log: u.log, recentIds: ['494', '8348', '825'], weights: u.weights, water: u.water, notes: u.notes, workouts: u.workouts, planned: u.planned || [], customFoods: db.foods, foodsVersion: '__FOODS_VERSION__' };
    },
    api_getFoods: function () { return FOODS; },
    api_getRange: function (a, b, as) {
      var u = who(as), f = function (x) { return x.date >= a && x.date <= b; };
      return { log: u.log.filter(f), notes: u.notes.filter(f), water: u.water.filter(f), workouts: u.workouts.filter(f), planned: (u.planned || []).filter(f) };
    },
    api_setWorkout: function (d, t) { db.workouts = db.workouts.filter(function (x) { return x.date !== d; }); if (t) db.workouts.push({ date: d, type: t }); return { ok: true }; },
    api_saveNote: function (d, t) { db.notes = db.notes.filter(function (x) { return x.date !== d; }); if (String(t).trim()) db.notes.push({ date: d, text: t }); return { ok: true }; },
    api_saveProfile: function (p) { db.profile = p; return { ok: true }; },
    api_addEntries: function (list) { return list.map(function (x) { var y = JSON.parse(JSON.stringify(x)); y.id = 'm' + (++id); db.log.push(y); return y; }); },
    api_updateEntry: function () { return { ok: true }; },
    api_deleteEntry: function () { return { ok: true }; },
    api_savePlan: function (p) { db.plan = p; return { ok: true }; },
    api_logWeight: function () { return { ok: true }; },
    api_setWater: function () { return { ok: true }; },
    api_addFood: function (f) { f.id = 'u' + (++id); f.custom = true; f.mine = true; db.foods.unshift(f); return f; },
    api_addUser: function (em) { return { users: ['demo@example.com', 'wife@example.com', em], shared: !/noshare/.test(em), sheetUrl: 'https://docs.google.com/spreadsheets/d/demo/edit', error: /noshare/.test(em) ? 'demo: sharing refused' : '' }; },
    api_addPlanned: function (list) { return list.map(function (x) { var y = JSON.parse(JSON.stringify(x)); y.id = 'p' + (++id); y.status = ''; y.logId = ''; db.planned.push(y); return y; }); },
    api_updatePlanned: function () { return { ok: true }; },
    api_deletePlanned: function (ids) { db.planned = db.planned.filter(function (p) { return ids.indexOf(p.id) < 0; }); return { ok: true }; },
    api_eatPlanned: function (items) { return { entries: items.map(function (it) { var p = db.planned.filter(function (x) { return x.id === it.id; })[0]; p.status = 'eaten'; var y = Object.assign({}, p, it, { id: 'm' + (++id) }); delete y.status; delete y.logId; db.log.push(y); p.logId = y.id; return { plannedId: p.id, entry: y }; }) }; },
    api_removeUser: function (em) { return ['demo@example.com']; }
  };
  function runner(ok, bad) {
    var r = {};
    r.withSuccessHandler = function (f) { return runner(f, bad); };
    r.withFailureHandler = function (f) { return runner(ok, f); };
    Object.keys(api).forEach(function (k) {
      r[k] = function () { var a = arguments; setTimeout(function () { try { var v = api[k].apply(null, a); ok && ok(JSON.parse(JSON.stringify(v))); } catch (err) { bad && bad(err); } }, 120); };
    });
    return r;
  }
  window.google = { script: { run: runner() } };
  // Demo for the barcode lookup (the real app asks Open Food Facts): 1234567890128 is a sample product.
  window.MIMI_BARCODE_LOOKUP = function (code) {
    return new Promise(function (res) {
      setTimeout(function () {
        res(code === '1234567890128' ? { status: 1, product: { product_name: 'חטיף חלבון לדוגמה', brands: 'דמו', serving_quantity: 50, nutriments: { 'energy-kcal_100g': 360, proteins_100g: 33, carbohydrates_100g: 38, fat_100g: 9, fiber_100g: 6 } } } : { status: 0 });
      }, 400);
    });
  };
})();
