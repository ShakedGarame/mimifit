// Lib.js: pure logic shared by the server (Apps Script), the page and the node tests.
// No Google APIs here. Every number rule comes from the approved plan (see docs/plan.md).

var APP_NAME = 'מימיפיט';
var APP_VERSION = '1.5.0';

var MEALS = [
  { key: 'breakfast', label: 'בוקר', time: '08:00' },
  { key: 'lunch', label: 'צהריים', time: '13:00' },
  { key: 'dinner', label: 'ערב', time: '19:30' },
  { key: 'snack', label: 'נשנושים', time: '16:30' }
];

var ACTIVITY = [
  { key: 'sedentary', label: 'יושבני (כמעט בלי פעילות)', factor: 1.2 },
  { key: 'light', label: 'קל (1–3 אימונים בשבוע)', factor: 1.375 },
  { key: 'moderate', label: 'בינוני (3–5 אימונים בשבוע)', factor: 1.55 },
  { key: 'active', label: 'פעיל (6–7 אימונים בשבוע)', factor: 1.725 },
  { key: 'very', label: 'פעיל מאוד (עבודה פיזית ואימונים)', factor: 1.9 }
];

var WORKOUTS = [
  { key: 'strength', label: 'כוח', ic: '🏋️' },
  { key: 'cardio', label: 'אירובי', ic: '🏃' },
  { key: 'walk', label: 'הליכה', ic: '🚶' },
  { key: 'mobility', label: 'גמישות', ic: '🧘' },
  { key: 'sport', label: 'ספורט', ic: '⚽' },
  { key: 'other', label: 'אחר', ic: '✨' }
];
function workoutOf(key) { for (var i = 0; i < WORKOUTS.length; i++) if (WORKOUTS[i].key === key) return WORKOUTS[i]; return null; }
var GOALS = [
  { key: 'lose', label: 'ירידה' },
  { key: 'maintain', label: 'שמירה' },
  { key: 'gain', label: 'עלייה במסה' }
];

var DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
var DAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function round_(x, d) { var m = Math.pow(10, d || 0); return Math.round(x * m) / m; }
function clamp_(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function num_(v, def) { var n = Number(v); return isFinite(n) ? n : (def === undefined ? 0 : def); }

function activityOf(key) {
  for (var i = 0; i < ACTIVITY.length; i++) if (ACTIVITY[i].key === key) return ACTIVITY[i];
  return ACTIVITY[2];
}

function mealOf(key) {
  for (var i = 0; i < MEALS.length; i++) if (MEALS[i].key === key) return MEALS[i];
  return MEALS[3];
}

// Mifflin-St Jeor
function calcBMR(p) {
  var base = 10 * num_(p.weightKg) + 6.25 * num_(p.heightCm) - 5 * num_(p.age);
  return p.sex === 'female' ? base - 161 : base + 5;
}

function defaultProfile() {
  return {
    name: '', sex: 'male', age: 30, weightKg: 80, heightCm: 178,
    activity: 'moderate', goal: 'lose', rate: 500, targetWeightKg: '',
    pregnant: false, waterGoalMl: '', mealTimes: { breakfast: '08:00', lunch: '13:00', dinner: '19:30', snack: '16:30' },
    overrides: { kcal: '', protein: '', fat: '', carbs: '' }, fatPct: 30, weekStart: 0
  };
}

// Returns the daily targets for a profile, or {ok:false, reason} when the app shouldn't compute targets.
function calcTargets(p) {
  p = p || {};
  var age = num_(p.age), w = num_(p.weightKg), h = num_(p.heightCm);
  if (!age || !w || !h) return { ok: false, reason: 'missing', message: 'צריך למלא גיל, משקל וגובה כדי לחשב יעדים.' };
  if (age < 18) return { ok: false, reason: 'minor', message: 'החישובים כאן מיועדים למבוגרים. מתחת לגיל 18 כדאי לבנות תפריט עם רופא או דיאטנית.' };
  if (p.sex === 'female' && p.pregnant) return { ok: false, reason: 'pregnant', message: 'בהריון או בהנקה הצרכים משתנים. היעדים כאן לא מתאימים, וכדאי לבנות אותם עם רופא או דיאטנית. אפשר עדיין לרשום ארוחות.' };

  var warnings = [];
  var bmr = calcBMR(p);
  var act = activityOf(p.activity);
  var tdee = bmr * act.factor;
  var goal = p.goal || 'maintain';
  var kcal = tdee;
  if (goal === 'lose') {
    var def = clamp_(num_(p.rate, 500) || 500, 300, 750);
    kcal = tdee - def;
  } else if (goal === 'gain') {
    var sur = clamp_(num_(p.rate, 300) || 300, 250, 400);
    kcal = tdee + sur;
  }
  if (kcal < bmr) {
    kcal = bmr;
    warnings.push('הגרעון שבחרת היה מוריד את היעד מתחת לצריכת המנוחה של הגוף, אז העליתי אותו לרמה הזו.');
  }

  var perKg;
  if (goal === 'lose') perKg = 2.0;
  else if (goal === 'gain') perKg = 1.8;
  else perKg = p.activity === 'sedentary' ? 1.0 : 1.6;
  if (age >= 65 && perKg < 1.2) perKg = 1.2;
  var protein = perKg * w;

  var fatPct = clamp_(num_(p.fatPct, 30) || 30, 20, 35);
  var fat = kcal * fatPct / 100 / 9;

  var o = p.overrides || {};
  if (num_(o.kcal)) kcal = num_(o.kcal);
  if (num_(o.protein)) protein = num_(o.protein);
  if (num_(o.fat)) fat = num_(o.fat);
  var carbs = (kcal - protein * 4 - fat * 9) / 4;
  if (num_(o.carbs)) carbs = num_(o.carbs);
  if (carbs < 50) warnings.push('נשאר מעט מקום לפחמימות. כדאי לבדוק את היעדים הידניים.');
  if (carbs < 0) carbs = 0;

  var water = num_(p.waterGoalMl) || (p.sex === 'female' ? 2000 : 2500);
  return {
    ok: true,
    bmr: Math.round(bmr), tdee: Math.round(tdee), kcal: Math.round(kcal),
    protein: Math.round(protein), fat: Math.round(fat), carbs: Math.round(carbs),
    fiber: Math.round(kcal / 1000 * 14), waterMl: water,
    proteinPerKg: round_(protein / w, 1), perMealProtein: [Math.round(Math.max(20, 0.25 * w)), 40],
    activityFactor: act.factor, fatPct: fatPct, warnings: warnings
  };
}

// food: {kcal, protein, carbs, fat, fiber} per 100 g
function nutrientsFor(food, grams) {
  var k = num_(grams) / 100;
  return {
    kcal: round_(num_(food.kcal) * k, 0),
    protein: round_(num_(food.protein) * k, 1),
    carbs: round_(num_(food.carbs) * k, 1),
    fat: round_(num_(food.fat) * k, 1),
    fiber: round_(num_(food.fiber) * k, 1)
  };
}

function sumEntries(entries) {
  var t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  (entries || []).forEach(function (e) {
    t.kcal += num_(e.kcal); t.protein += num_(e.protein); t.carbs += num_(e.carbs);
    t.fat += num_(e.fat); t.fiber += num_(e.fiber);
  });
  return { kcal: Math.round(t.kcal), protein: round_(t.protein, 1), carbs: round_(t.carbs, 1), fat: round_(t.fat, 1), fiber: round_(t.fiber, 1) };
}

function byMeal(entries) {
  var out = {};
  MEALS.forEach(function (m) { out[m.key] = []; });
  (entries || []).forEach(function (e) { (out[e.meal] || out.snack).push(e); });
  Object.keys(out).forEach(function (k) {
    out[k].sort(function (a, b) { return String(a.time || '').localeCompare(String(b.time || '')); });
  });
  return out;
}

// ---- dates (local, as yyyy-mm-dd strings) ----
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function toISO(d) { return d.getFullYear() + '-' + pad2_(d.getMonth() + 1) + '-' + pad2_(d.getDate()); }
function fromISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
function addDays(s, n) { var d = fromISO(s); d.setDate(d.getDate() + n); return toISO(d); }
function weekStartOf(s, startDay) { var d = fromISO(s); var diff = (d.getDay() - (startDay || 0) + 7) % 7; return addDays(s, -diff); }
function weekDates(s, startDay) { var a = weekStartOf(s, startDay), out = []; for (var i = 0; i < 7; i++) out.push(addDays(a, i)); return out; }
function dayIndex(s) { return fromISO(s).getDay(); }
function hebDate(s) { var d = fromISO(s); return 'יום ' + DAY_NAMES[d.getDay()] + ', ' + d.getDate() + '.' + (d.getMonth() + 1); }

// ---- search ----
var FINALS_ = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
function normalizeHe(s) {
  return String(s || '').toLowerCase()
    .replace(/[֑-ׇ]/g, '')
    .replace(/[״"׳'`]/g, '')
    .replace(/[ךםןףץ]/g, function (c) { return FINALS_[c]; })
    .replace(/[,.()\-\/]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// foods: [{id, name, curated, ...}], recentIds: most recent first
function searchFoods(foods, query, recentIds, limit) {
  var q = normalizeHe(query);
  limit = limit || 30;
  var recentRank = {};
  (recentIds || []).forEach(function (id, i) { if (!(id in recentRank)) recentRank[id] = i; });
  if (!q) {
    return (recentIds || []).map(function (id) { return foods.find ? foods.find(function (f) { return String(f.id) === String(id); }) : null; })
      .filter(Boolean).slice(0, limit);
  }
  var words = q.split(' ');
  var scored = [];
  for (var i = 0; i < foods.length; i++) {
    var f = foods[i];
    var n = f._n || (f._n = normalizeHe(f.name));
    var ok = true;
    for (var j = 0; j < words.length; j++) if (n.indexOf(words[j]) < 0) { ok = false; break; }
    if (!ok) continue;
    var s = 0;
    if (n === q) s += 1000;
    if (n.indexOf(q) === 0) s += 300;
    else if ((' ' + n).indexOf(' ' + words[0]) >= 0) s += 120;
    if (f.custom) s += 450;
    if (f.curated) s += 400;
    if (String(f.id) in recentRank) s += 500 - Math.min(recentRank[String(f.id)], 50) * 5;
    s -= Math.min(n.length, 80);
    scored.push({ f: f, s: s });
  }
  scored.sort(function (a, b) { return b.s - a.s; });
  return scored.slice(0, limit).map(function (x) { return x.f; });
}

// Parses the compact foods text produced by build.js: one food per line, fields split by "|"
function parseFoods(text) {
  var out = [];
  String(text || '').split('\n').forEach(function (line) {
    if (!line) return;
    var p = line.split('|');
    out.push({ id: p[0], name: p[1], kcal: +p[2], protein: +p[3], carbs: +p[4], fat: +p[5], fiber: +p[6],
      unit: p[7] || '', unitG: +p[8] || 0, cat: p[9] || '', curated: p[10] === '1' });
  });
  return out;
}

// ---- weight ----
// weights: [{date, kg}] any order. Returns trend info and a rule-based suggestion.
function weightTrend(weights, goal) {
  var w = (weights || []).filter(function (x) { return num_(x.kg) > 0; }).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  if (!w.length) return { count: 0 };
  var last = w[w.length - 1];
  function avgBetween(from, to) {
    var xs = w.filter(function (x) { return x.date > from && x.date <= to; });
    if (!xs.length) return null;
    return xs.reduce(function (s, x) { return s + num_(x.kg); }, 0) / xs.length;
  }
  var a1 = avgBetween(addDays(last.date, -7), last.date);
  var a2 = avgBetween(addDays(last.date, -14), addDays(last.date, -7));
  var a3 = avgBetween(addDays(last.date, -21), addDays(last.date, -14));
  var res = { count: w.length, last: last, weekAvg: a1 === null ? null : round_(a1, 1), prevWeekAvg: a2 === null ? null : round_(a2, 1) };
  if (a1 !== null && a2 !== null) {
    var change = a1 - a2;
    res.weeklyChange = round_(change, 2);
    var pct = change / a2 * 100;
    if (goal === 'lose') {
      if (pct < -1) res.advice = { level: 'warn', text: 'הירידה בשבוע האחרון מהירה מ-1% ממשקל הגוף. כדאי להוסיף כ-150 קלוריות ביום כדי לשמור על השריר.', kcalDelta: 150 };
      else if (change > -0.1 && a3 !== null && a2 - a3 > -0.1) res.advice = { level: 'info', text: 'כבר שבועיים הממוצע לא יורד. אפשר להוריד כ-150 קלוריות ביום, או להוסיף הליכה יומית.', kcalDelta: -150 };
      else if (change <= -0.1) res.advice = { level: 'good', text: 'יורד בקצב טוב. ממשיכים ככה.' };
    } else if (goal === 'gain') {
      if (change > 0.5) res.advice = { level: 'warn', text: 'העלייה בשבוע האחרון מהירה. כדאי להוריד כ-150 קלוריות ביום כדי שרוב העלייה תהיה שריר.', kcalDelta: -150 };
      else if (change < 0.1 && a3 !== null && a2 - a3 < 0.1) res.advice = { level: 'info', text: 'כבר שבועיים המשקל לא עולה. אפשר להוסיף כ-150 קלוריות ביום.', kcalDelta: 150 };
      else if (change >= 0.1) res.advice = { level: 'good', text: 'עולה בקצב מבוקר. ממשיכים ככה.' };
    } else {
      if (Math.abs(change) > 0.5) res.advice = { level: 'info', text: 'המשקל זז יותר מחצי קילו בשבוע. אם זה ממשיך, כדאי לעדכן את המשקל בפרופיל.' };
    }
  }
  return res;
}

// ---- the coach: rule-based, no AI ----
var DAILY_TIPS = [
  'חצי מהצלחת ירקות, רבע חלבון ורבע דגנים מלאים. זו הצלחת שמשרד הבריאות ממליץ עליה.',
  'מים הם המשקה המומלץ. כוס לפני כל ארוחה עוזרת להגיע ליעד.',
  'קטניות (עדשים, חומוס, שעועית) נותנות חלבון וסיבים יחד. אפשר לשלב אותן כמה פעמים בשבוע.',
  'עדיף לחלק את החלבון לאורך היום, כ-20 עד 40 גרם בכל ארוחה, במקום הכל בערב.',
  'פירות שלמים עדיפים על מיץ: יש בהם סיבים, והם משביעים יותר.',
  'לחם מלא, אורז מלא ושיבולת שועל נותנים יותר סיבים מהגרסאות הלבנות.',
  'אגוזים ושקדים בריאים, אבל צפופים בקלוריות. חופן קטן (כ-30 גרם) הוא מנה.',
  'שמן זית עדיף על חמאה ומרגרינה, ובכמות מדודה: כף אחת היא כ-120 קלוריות.',
  'ממליצים על 150 דקות פעילות אירובית בשבוע, ועוד שני אימוני כוח.',
  'שינה של 7 שעות ומעלה עוזרת לשלוט בתיאבון ובהתאוששות מאימונים.',
  'משקאות ממותקים מוסיפים הרבה קלוריות בלי לשבוע. כדאי להחליף במים או בסודה.',
  'שוקלים את עצמם באותה שעה, אחרי שירותים ולפני אוכל. הממוצע השבועי חשוב יותר מהמספר היומי.',
  'דגים פעם או פעמיים בשבוע נותנים חלבון ושומנים טובים.',
  'ארוחה שמתוכננת מראש נאכלת בשקט. אפשר לתכנן את השבוע במסך "שבוע".'
];

function dailyTip(dateStr) {
  var d = fromISO(dateStr || toISO(new Date()));
  var start = new Date(d.getFullYear(), 0, 1, 12);
  var day = Math.round((d - start) / 86400000);
  return DAILY_TIPS[day % DAILY_TIPS.length];
}

// Picks up to n foods that fit the gap: high in the missing nutrient per calorie and fit the calories left.
// opts: {isExcluded: fn(food), pantry: {id: 1}} - excluded foods are never offered, foods at home come first.
function pickFoodsFor(foods, nutrient, gap, kcalLeft, n, opts) {
  opts = opts || {};
  var ex = opts.isExcluded || function () { return false; }, pantry = opts.pantry || {};
  var cands = foods.filter(function (f) {
    var home = !!pantry[String(f.id)];
    return (home || (f.curated && f.unitG > 0)) && num_(f[nutrient]) > 0 && !/יבש|לא מבושל|אבקת/.test(f.name) && !ex(f);
  }).map(function (f) {
    var g = f.unitG > 0 ? f.unitG : 100, nn = nutrientsFor(f, g);
    return { f: f, g: g, portion: nn, home: !!pantry[String(f.id)], density: nn[nutrient] / Math.max(nn.kcal, 1) };
  }).filter(function (x) {
    return x.portion[nutrient] >= (nutrient === 'fiber' ? 2 : 8) && x.portion.kcal <= Math.max(kcalLeft, 150) && x.portion.kcal >= 20;
  });
  cands.sort(function (a, b) { return (b.home - a.home) || (b.density - a.density); });
  var out = [], cats = {};
  for (var i = 0; i < cands.length && out.length < (n || 3); i++) {
    var c = cands[i], cat = c.home ? 'home' + i : c.f.cat;
    if (cats[cat] >= 1) continue;
    cats[cat] = (cats[cat] || 0) + 1;
    out.push({ id: c.f.id, name: c.f.name, unit: c.f.unitG > 0 ? c.f.unit : '100 גרם', grams: c.g, amount: c.portion[nutrient], kcal: c.portion.kcal, home: c.home });
  }
  return out;
}

// ctx: {totals, targets, entries, waterMl, hour, foods, date, pick: {isExcluded, pantry}}
function coachTips(ctx) {
  var tips = [];
  var t = ctx.targets, s = ctx.totals || sumEntries(ctx.entries);
  var hour = ctx.hour === undefined ? new Date().getHours() : ctx.hour;
  if (!t || !t.ok) return [{ level: 'info', text: (t && t.message) || 'מלאו את הפרופיל כדי לקבל יעדים.' }];
  var dayPart = clamp_((hour - 7) / 14, 0, 1); // how much of the eating day has passed
  var kcalLeft = t.kcal - s.kcal;
  var meals = byMeal(ctx.entries || []);

  if (!(ctx.entries || []).length) {
    tips.push({ level: 'info', text: hour < 11 ? 'בוקר טוב! מתחילים ברישום ארוחת הבוקר.' : 'עוד לא נרשם אוכל היום. אפשר להעתיק ארוחה מאתמול בלחיצה.' });
  }

  if (s.kcal > t.kcal * 1.1) {
    tips.push({ level: 'warn', text: 'עברת את יעד הקלוריות ב-' + Math.round(s.kcal - t.kcal) + '. לא נורא: מחר יום חדש, והממוצע השבועי הוא מה שקובע.' });
  } else if (hour >= 20 && kcalLeft > t.kcal * 0.35) {
    tips.push({ level: 'info', text: 'נשארו עוד ' + Math.round(kcalLeft) + ' קלוריות. אכילה מעט מדי לאורך זמן פוגעת בשריר ובאנרגיה, אז כדאי ארוחת ערב מסודרת.' });
  }

  var pGap = t.protein - s.protein;
  if (pGap > t.protein * (1 - dayPart) * 0.6 + 10 && hour >= 12) {
    var picks = ctx.foods ? pickFoodsFor(ctx.foods, 'protein', pGap, kcalLeft, 3, ctx.pick) : [];
    tips.push({ level: 'action', text: 'חסרים עוד ' + Math.round(pGap) + ' גרם חלבון היום.', picks: picks, nutrient: 'protein' });
  } else if (pGap <= 0 && s.protein > 0) {
    tips.push({ level: 'good', text: 'עמדת ביעד החלבון. כל הכבוד!' });
  }

  MEALS.slice(0, 3).forEach(function (m) {
    var items = meals[m.key];
    if (!items.length) return;
    var p = sumEntries(items).protein;
    if (p < 15) tips.push({ level: 'info', text: 'בארוחת ה' + m.label + ' היו רק ' + Math.round(p) + ' גרם חלבון. בפעם הבאה כדאי להוסיף מקור חלבון.' });
  });

  if (hour >= 17 && s.fiber < t.fiber * 0.5) {
    var fp = ctx.foods ? pickFoodsFor(ctx.foods, 'fiber', t.fiber - s.fiber, kcalLeft, 3, ctx.pick) : [];
    tips.push({ level: 'action', text: 'הסיבים נמוכים היום (' + Math.round(s.fiber) + ' מתוך ' + t.fiber + ' גרם). ירקות, קטניות ודגנים מלאים יעזרו.', picks: fp, nutrient: 'fiber' });
  }

  var water = num_(ctx.waterMl);
  if (hour >= 14 && water < t.waterMl * dayPart * 0.7) {
    tips.push({ level: 'info', text: 'שתית עד עכשיו ' + (water / 1000).toFixed(1) + ' ליטר. כדאי כוס מים עכשיו.' });
  }

  tips.push({ level: 'tip', text: dailyTip(ctx.date) });
  return tips;
}

// ---- weekly plan ----
// plan: {"0": {breakfast: {time, items:[{foodId, name, grams, kcal, protein, carbs, fat, fiber}]}, ...}, ... "6": {...}}
function planDayTotals(plan, dow) {
  var d = (plan || {})[String(dow)] || {};
  var all = [];
  MEALS.forEach(function (m) { ((d[m.key] || {}).items || []).forEach(function (x) { all.push(x); }); });
  return sumEntries(all);
}

function weekSummary(entriesByDate, dates, targets) {
  var days = dates.map(function (dt) {
    var s = sumEntries(entriesByDate[dt] || []);
    return { date: dt, totals: s, logged: (entriesByDate[dt] || []).length > 0 };
  });
  var logged = days.filter(function (d) { return d.logged; });
  var avg = null;
  if (logged.length) {
    avg = sumEntries(logged.map(function (d) { return d.totals; }));
    ['kcal', 'protein', 'carbs', 'fat', 'fiber'].forEach(function (k) { avg[k] = round_(avg[k] / logged.length, k === 'kcal' ? 0 : 1); });
  }
  var hitProtein = targets && targets.ok ? logged.filter(function (d) { return d.totals.protein >= targets.protein * 0.9; }).length : 0;
  return { days: days, loggedDays: logged.length, avg: avg, proteinDays: hitProtein };
}

// ---- foods the user doesn't eat (v1.3) ----
// Matching is by the food's name only. Each preset lists name words; "=word" means the whole word only,
// a phrase with a space matches anywhere in the name, any other word matches the start of a word.
var EXCLUDE_PRESETS = [
  { key: 'dairy', label: 'חלב ומוצריו', words: ['=חלב', '=חלבי', 'משקה חלב', 'אבקת חלב', 'גבינ', 'קוטג', 'יוגורט', 'יופלה', 'אשל', 'שמנת', 'חמאה', 'בולגרית', 'צפתית', 'מוצרל', 'פרמזן', 'ריקוטה', 'קשקבל', 'צהובה', 'מעדן', 'שוקו', 'גלידה', 'מילקי', 'פודינג', 'קפה הפוך', 'קפוצ', 'לאטה', 'מילקשייק', 'רוגלך', 'עוגת גבינה'] },
  { key: 'gluten', label: 'גלוטן / חיטה', words: ['לחם', 'לחמני', 'פית', 'לאפה', 'טורטיה', 'חלה', 'בגט', 'בייגל', 'כריך', 'טוסט', 'חיטה', 'קמח', 'פסטה', 'ספגטי', 'מקרוני', 'אטרי', 'פתיתים', 'קוסקוס', 'בורגול', 'פריקה', 'סולת', 'שעורה', 'שיפון', 'כוסמין', 'שיבולת', 'גרנולה', 'קורנפלקס', 'דגני', 'עוגה', 'עוגת', 'עוגי', 'ביסקוויט', 'וופל', 'קרקר', 'בייגלה', 'מאפה', 'בורקס', 'בצק', 'פיצה', 'שניצל', 'קרואסון', 'מלוואח', 'ג׳חנון', 'פנקייק', 'קרפ', 'סופגני', 'רוגלך', 'קציצ', 'בירה'] },
  { key: 'nuts', label: 'בוטנים ואגוזים', words: ['בוטנ', 'במבה', 'אגוז', 'שקד', 'קשיו', 'פקאן', 'פיסטוק', 'לוז', 'מקדמיה', 'ברזיל', 'נוגט', 'פרלין', 'מרציפן', 'נוטלה', 'ממרח שוקולד'] },
  { key: 'eggs', label: 'ביצים', words: ['ביצ', 'חביתה', 'שקשוקה', 'מיונז', 'פנקייק', 'חלה'] },
  { key: 'fish', label: 'דגים', words: ['=דג', 'דגים', 'סלמון', 'טונה', 'סרדין', 'בקלה', 'אמנון', 'דניס', 'לברק', 'מקרל', 'הרינג', 'אנשובי', 'טילפיה', 'מושט', 'בורי', 'לוקוס', 'קרפיון', 'שפרוט', 'פורל', 'סושי', 'נסיכת הנילוס', 'ביקלה'] },
  { key: 'seafood', label: 'פירות ים', words: ['שרימפס', 'חסילון', 'קלמרי', 'סרטנ', 'לובסטר', 'צדפ', 'תמנון', 'פירות ים'] },
  { key: 'soy', label: 'סויה', words: ['סויה', 'טופו', 'אדממה', 'מיסו', 'טמפה', 'שניצל תירס'] },
  { key: 'sesame', label: 'שומשום', words: ['שומשום', 'טחינ', 'חלבה', 'חומוס'] },
  { key: 'meat', label: 'בשר ועוף', words: ['בשר', 'בקר', 'עוף', 'הודו', 'כבש', 'טלה', 'עגל', 'שניצל', 'קבב', 'המבורגר', 'נקניק', 'פסטרמה', 'סלמי', 'שווארמה', 'כבד', 'קציצ', 'סטייק', 'אנטריקוט', 'צלי', 'פרגי', 'כנפיים', 'שוקיים', 'כרעיים', 'חזה עוף', 'פילה עוף', 'מרגז', 'ג׳חנון בשר'] }
];

// strip: phrases taken out of the name before matching (soybean oil is not soy protein).
// unless: phrases that mean the group doesn't apply (פרווה, ללא גלוטן).
var EXCLUDE_EXTRA = {
  dairy: { strip: ['חמאת בוטנים', 'חמאת שקדים', 'חמאת קקאו', 'חמאת שומשום'], unless: ['פרווה', 'טבעוני'] },
  gluten: { unless: ['ללא גלוטן', 'נטול גלוטן'] },
  nuts: { strip: ['אגוז מוסקט', 'אגוז קוקוס', 'אגוזי קוקוס'] },
  soy: { strip: ['שמן סויה'] }
};
function compileGroup_(words, extra) {
  var g = { exact: {}, prefix: [], phrase: [], anywhere: [], strip: [], unless: [] };
  words.forEach(function (r) {
    if (r.charAt(0) === '=') g.exact[normalizeHe(r.slice(1))] = 1;
    else if (r.charAt(0) === '~') g.anywhere.push(normalizeHe(r.slice(1)));
    else if (r.indexOf(' ') >= 0) g.phrase.push(normalizeHe(r));
    else g.prefix.push(normalizeHe(r));
  });
  g.strip = ((extra && extra.strip) || []).map(normalizeHe);
  g.unless = ((extra && extra.unless) || []).map(normalizeHe);
  return g;
}
function groupHits_(g, name) {
  var n = name, i, j;
  for (i = 0; i < g.unless.length; i++) if (n.indexOf(g.unless[i]) >= 0) return false;
  for (i = 0; i < g.strip.length; i++) n = n.split(g.strip[i]).join(' ');
  var words = n.split(' ');
  for (i = 0; i < words.length; i++) {
    if (!words[i]) continue;
    if (g.exact[words[i]]) return true;
    for (j = 0; j < g.prefix.length; j++) if (g.prefix[j] && words[i].indexOf(g.prefix[j]) === 0) return true;
  }
  for (j = 0; j < g.phrase.length; j++) if (g.phrase[j] && n.indexOf(g.phrase[j]) >= 0) return true;
  for (j = 0; j < g.anywhere.length; j++) if (g.anywhere[j] && n.indexOf(g.anywhere[j]) >= 0) return true;
  return false;
}
// excludes: {presets:['dairy',...], words:['פטריות',...]} -> function(food), true when the food is excluded.
// Words the user types match anywhere in the name.
function makeExcluder(excludes) {
  excludes = excludes || {};
  var groups = [];
  (excludes.presets || []).forEach(function (k) {
    EXCLUDE_PRESETS.forEach(function (p) { if (p.key === k) groups.push(compileGroup_(p.words, EXCLUDE_EXTRA[k])); });
  });
  var own = (excludes.words || []).map(function (w) { return String(w || '').trim(); }).filter(Boolean).map(function (w) { return '~' + w; });
  if (own.length) groups.push(compileGroup_(own));
  if (!groups.length) return function () { return false; };
  var cache = {};
  return function (food) {
    if (!food || !food.name) return false;
    var key = String(food.id) + '|' + food.name;
    if (key in cache) return cache[key];
    var n = normalizeHe(food.name), hit = false;
    for (var i = 0; i < groups.length && !hit; i++) hit = groupHits_(groups[i], n);
    cache[key] = hit;
    return hit;
  };
}

// ---- food groups for portion counting ----
var VEG_WORDS = ['ירק', 'ירקות', 'עגבני', 'מלפפון', 'גזר', 'חסה', 'כרוב', 'כרובית', 'ברוקולי', 'פלפל', 'קישוא', 'חציל', 'בצל', 'פטרי', 'תרד', 'מנגולד', 'סלק', 'דלעת', 'שעועית ירוקה', 'סלרי', 'צנון', 'קולרבי', 'אספרגוס', 'ארטישוק', 'שומר', 'כרישה', 'עלי בייבי', 'רוקט', 'נבטים'];
var FRUIT_WORDS = ['פרי', 'פירות', 'תפוח', 'בננ', 'תפוז', 'אגס', 'ענב', 'אבטיח', 'מלון', 'תות', 'אפרסק', 'נקטרינ', 'שזיף', 'קלמנטינ', 'מנדרינ', 'אשכולית', 'מנגו', 'אננס', 'קיווי', 'רימון', 'דובדבן', 'משמש', 'תאנ', 'פפאיה', 'פומלה', 'פומלית', 'אוכמנ', 'פטל', 'ליצ׳י', 'אפרסמון', 'גויאבה'];
var NOT_PRODUCE = ['מיץ', 'משקה', 'נקטר', 'ריבה', 'עוגה', 'עוגת', 'פאי', 'יוגורט', 'מעדן', 'גלידה', 'שמנת', 'רוטב', 'קטשופ', 'מטוגן', 'צ׳יפס', 'מיובש', 'מסוכר', 'סירופ', 'ממרח', 'בשמן', 'פירה', 'שניצל', 'פשטידה', 'מרק', 'אבקת', 'חטיף', 'סוכריה', 'פלפל שחור', 'פלפל לבן', 'פלפל אנגלי', 'בצל מטוגן', 'תפוח אדמה', 'תפוחי אדמה', 'אדמה'];
function hasWord_(n, list) {
  var words = n.split(' ');
  for (var i = 0; i < list.length; i++) {
    var w = normalizeHe(list[i]);
    if (w.indexOf(' ') >= 0) { if (n.indexOf(w) >= 0) return true; continue; }
    for (var j = 0; j < words.length; j++) if (words[j].indexOf(w) === 0) return true;
  }
  return false;
}
// 'veg' | 'fruit' | '' for a food or a log entry (by its name; the curated category wins when present)
var NOT_PRODUCE_FIRST = ['פירות ים', 'תפוח אדמה', 'תפוחי אדמה', 'אבוקדו', 'תירס', 'בטטה', 'זית', 'זיתים', 'קטשופ'];
function produceGroup(food) {
  if (!food || !food.name) return '';
  var n = normalizeHe(food.name);
  if (hasWord_(n, NOT_PRODUCE_FIRST)) return '';
  if (food.cat === 'ירקות') return 'veg';
  if (food.cat === 'פירות') return 'fruit';
  if (food.cat && food.curated) return '';
  if (hasWord_(n, NOT_PRODUCE)) return '';
  // The main ingredient leads the name: "גזר, מבושל" is a vegetable, "גבינה עם פלפלים" is not.
  var w = n.split(' '), lead = w[0] === 'סלט' || w[0] === 'לקט' ? (w[1] || '') : w[0];
  var kcal = food.grams === undefined ? num_(food.kcal) : (num_(food.grams) ? num_(food.kcal) / num_(food.grams) * 100 : 0);
  if (hasWord_(lead, VEG_WORDS) && kcal < 110) return 'veg';
  if (hasWord_(lead, FRUIT_WORDS) && kcal < 180) return 'fruit';
  return '';
}

// Our own portions: protein 20 g, carbs 20 g, fat 10 g, vegetables 100 g, fruit 150 g, a cup of water 250 ml.
var PORTION = { protein: 20, carbs: 20, fat: 10, veg: 100, fruit: 150, cup: 250 };
function portionsFor(entries, targets, waterMl, foodsById) {
  var s = sumEntries(entries || []), veg = 0, fruit = 0;
  (entries || []).forEach(function (e) {
    var f = foodsById && foodsById[String(e.foodId)];
    var g = produceGroup(f ? { name: f.name, cat: f.cat, curated: f.curated, kcal: f.kcal } : e);
    if (g === 'veg') veg += num_(e.grams); else if (g === 'fruit') fruit += num_(e.grams);
  });
  var t = targets && targets.ok ? targets : null, q = function (x) { return Math.round(x * 4) / 4; };
  return [
    { key: 'protein', label: 'חלבון', have: q(s.protein / PORTION.protein), goal: t ? Math.round(t.protein / PORTION.protein) : 0, color: 'var(--p)' },
    { key: 'carbs', label: 'פחמימות', have: q(s.carbs / PORTION.carbs), goal: t ? Math.round(t.carbs / PORTION.carbs) : 0, color: 'var(--c)' },
    { key: 'fat', label: 'שומן', have: q(s.fat / PORTION.fat), goal: t ? Math.round(t.fat / PORTION.fat) : 0, color: 'var(--f)' },
    { key: 'veg', label: 'ירקות', have: q(veg / PORTION.veg), goal: 4, color: 'var(--fi)' },
    { key: 'fruit', label: 'פירות', have: q(fruit / PORTION.fruit), goal: 2, color: 'var(--o)' },
    { key: 'cups', label: 'כוסות מים', have: Math.floor(num_(waterMl) / PORTION.cup), goal: Math.ceil(((t && t.waterMl) || 2500) / PORTION.cup), color: 'var(--w)' }
  ];
}

// ---- daily score out of 100, "so far" ----
// ctx: {targets, entries, waterMl, portions, workoutDone, plannedWorkout}
function dayScore(ctx) {
  var t = ctx.targets;
  if (!t || !t.ok) return null;
  var s = sumEntries(ctx.entries || []), parts = [];
  var kc = s.kcal <= t.kcal * 1.1 ? Math.min(1, s.kcal / t.kcal) : Math.max(0, 1 - (s.kcal / t.kcal - 1.1) / 0.3);
  parts.push({ key: 'kcal', label: 'קלוריות לפי היעד', max: 30, got: Math.round(30 * kc) });
  parts.push({ key: 'protein', label: 'חלבון', max: 25, got: Math.round(25 * Math.min(1, s.protein / t.protein)) });
  var por = ctx.portions || [], vf = 0;
  por.forEach(function (p) { if (p.key === 'veg' || p.key === 'fruit') vf += Math.min(p.have, p.goal); });
  parts.push({ key: 'produce', label: 'ירקות ופירות', max: 15, got: Math.round(15 * Math.min(1, vf / 6)) });
  parts.push({ key: 'water', label: 'מים', max: 15, got: Math.round(15 * Math.min(1, num_(ctx.waterMl) / t.waterMl)) });
  var mealsLogged = 0, bm = byMeal(ctx.entries || []);
  MEALS.slice(0, 3).forEach(function (m) { if (bm[m.key].length) mealsLogged++; });
  parts.push({ key: 'log', label: 'רישום הארוחות', max: 5, got: Math.round(5 * mealsLogged / 3) });
  var wp = ctx.plannedWorkout, wGot = ctx.workoutDone ? 10 : (wp && wp.type === 'rest' ? 10 : 0);
  parts.push({ key: 'workout', label: wp && wp.type === 'rest' ? 'יום מנוחה' : 'אימון', max: 10, got: wGot });
  var score = parts.reduce(function (a, p) { return a + p.got; }, 0);
  var word = score >= 90 ? 'יום מצוין' : score >= 70 ? 'יום טוב' : score >= 40 ? 'בדרך הנכונה' : 'רק מתחילים';
  return { score: score, word: word, parts: parts };
}

// ---- a line of motivation for the day (our own words) ----
var MOTIVATION = [
  'לא צריך יום מושלם. צריך עוד יום טוב.',
  'כל ארוחה היא הזדמנות חדשה. גם אחרי ארוחה פחות טובה.',
  'עקביות מנצחת שלמות. גם 80% מהזמן זה הרבה.',
  'הגוף שומע את מה שאתה עושה, לא את מה שאתה מתכנן.',
  'צעד קטן היום חוסך צעד גדול מחר.',
  'אף אחד לא נהיה חזק באימון אחד. כולם נהיו חזקים באימון הבא.',
  'הרישום הוא לא שיפוט. הוא מפה.',
  'מים, שינה, חלבון. שלושה דברים פשוטים שעושים את רוב העבודה.',
  'מה שנמדד, משתפר.',
  'היום לא חייב להיות קל. הוא רק צריך להיות שלך.',
  'מנוחה היא חלק מהאימון, לא הפסקה ממנו.',
  'עדיף הליכה של 20 דקות מאימון של שעה שלא קרה.',
  'המספר על המשקל משתנה כל יום. ההרגלים שלך הם מה שנשאר.',
  'כשקשה, מקטינים את הצעד. לא עוצרים את הדרך.',
  'הצלחת של היום בונה את הגוף של חודש הבא.',
  'אין ארוחה "הרוסה". יש ארוחה הבאה.',
  'הגרסה שלך מלפני חודש הייתה גאה בך היום.',
  'משמעת זה לזכור מה אתה רוצה הכי הרבה, לא רק עכשיו.',
  'כל כוס מים נחשבת.',
  'התקדמות איטית היא עדיין התקדמות.',
  'לא סופרים כמה פעמים נפלת, סופרים כמה פעמים חזרת.',
  'תכנון קטן בבוקר חוסך החלטה קשה בערב.',
  'חלבון בכל ארוחה. זה כל הסוד.',
  'הגוף שלך עובד בשבילך כל היום. מגיע לו דלק טוב.',
  'שבוע טוב בנוי מימים רגילים שעשית בהם את הדבר הנכון.',
  'אתה לא צריך מוטיבציה כל יום. אתה צריך הרגל.',
  'לפעמים הניצחון של היום הוא פשוט לרשום מה אכלת.',
  'ירקות קודם. השאר יסתדר.',
  'היום הוא יום טוב להתחיל, גם אם הוא יום רביעי.',
  'מה שתעשה ברוב הימים חשוב יותר ממה שתעשה בימים מיוחדים.'
];
function motivationFor(dateStr) {
  var d = fromISO(dateStr || toISO(new Date()));
  var start = new Date(d.getFullYear(), 0, 1, 12);
  var day = Math.round((d - start) / 86400000);
  return MOTIVATION[(day * 7 + 3) % MOTIVATION.length];
}

// ---- "what can I eat now from what's at home" ----
// opts: {foods (array or map), pantryIds, isExcluded, kcalLeft, proteinLeft, mealsLeft, n, maxKcal, maxProtein}
// A plate: a protein food, vegetables, and a carb that takes at most 40% of the meal's calories.
// Returns {ok, reason?, options:[{items:[{id,name,unit,grams,kcal,protein,carbs,fat,fiber}], totals}]}
function pantryRole_(f) {
  var kcal = Math.max(num_(f.kcal), 1), pk = num_(f.protein) * 4 / kcal, ck = num_(f.carbs) * 4 / kcal;
  var g = produceGroup(f);
  if (g === 'veg') return 'veg';
  if (g === 'fruit') return 'fruit';
  if (num_(f.protein) >= 8 && pk >= 0.3) return 'protein';
  if (ck >= 0.5 && num_(f.carbs) >= 10) return 'carb';
  if (num_(f.fat) * 9 / kcal >= 0.6) return 'fat';
  return 'other';
}
function roundG_(g) { return g >= 50 ? Math.round(g / 10) * 10 : Math.max(5, Math.round(g / 5) * 5); }
function itemFor_(f, grams) {
  var n = nutrientsFor(f, grams);
  return { id: String(f.id), name: f.name, unit: '', grams: grams, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber };
}
function pantryMeals(opts) {
  var byId = {};
  if (Array.isArray(opts.foods)) opts.foods.forEach(function (f) { byId[String(f.id)] = f; }); else byId = opts.foods || {};
  var ex = opts.isExcluded || function () { return false; };
  var have = (opts.pantryIds || []).map(function (id) { return byId[String(id)]; }).filter(function (f) { return f && num_(f.kcal) > 0 && !ex(f); });
  if (!have.length) return { ok: false, reason: 'empty', options: [] };
  var kcalLeft = num_(opts.kcalLeft), mealsLeft = Math.max(1, num_(opts.mealsLeft, 1));
  if (kcalLeft < 120) return { ok: false, reason: 'no_kcal', options: [] };
  var budget = clamp_(Math.min(kcalLeft / mealsLeft, num_(opts.maxKcal, Infinity) || Infinity), Math.min(200, kcalLeft), kcalLeft);
  var pTarget = clamp_(num_(opts.proteinLeft) / mealsLeft, 10, num_(opts.maxProtein, 45) || 45);
  var roles = { protein: [], carb: [], veg: [], fruit: [], fat: [], other: [] };
  have.forEach(function (f) { roles[pantryRole_(f)].push(f); });
  roles.protein.sort(function (a, b) { return b.protein / Math.max(b.kcal, 1) - a.protein / Math.max(a.kcal, 1); });
  var mains = roles.protein.length ? roles.protein : (roles.carb.length ? roles.carb : roles.other.concat(roles.fat, roles.fruit));
  var out = [];
  for (var i = 0; i < mains.length && out.length < (opts.n || 3); i++) {
    var m = mains[i], items = [], used = 0;
    if (roles.protein.length) {
      var g = roundG_(Math.min(pTarget / Math.max(num_(m.protein), 0.1) * 100, budget * 0.6 / num_(m.kcal) * 100, 400));
      if (g < 20) continue;
      items.push(itemFor_(m, g));
    } else {
      var g0 = roundG_(Math.min(budget * 0.7 / num_(m.kcal) * 100, 300));
      if (g0 < 20) continue;
      items.push(itemFor_(m, g0));
    }
    used = items[0].kcal;
    if (roles.veg.length) {
      var v = roles.veg[i % roles.veg.length], vg = 150;
      if (used + nutrientsFor(v, vg).kcal <= budget) { items.push(itemFor_(v, vg)); used += items[items.length - 1].kcal; }
    }
    if (roles.protein.length && roles.carb.length) {
      var c = roles.carb[i % roles.carb.length], rest = Math.min(budget * 0.95 - used, budget * 0.4);
      if (rest >= 60) { var cg = roundG_(Math.min(rest / num_(c.kcal) * 100, 300)); if (cg >= 20) { items.push(itemFor_(c, cg)); used += items[items.length - 1].kcal; } }
    }
    if (budget - used >= 80 && roles.fruit.length) {
      var fr = roles.fruit[i % roles.fruit.length], fg = roundG_(Math.min((budget - used) / num_(fr.kcal) * 100, 200));
      if (fg >= 50) { items.push(itemFor_(fr, fg)); used += items[items.length - 1].kcal; }
    }
    var tot = sumEntries(items);
    out.push({ items: items, totals: tot });
  }
  return { ok: out.length > 0, reason: out.length ? '' : 'no_fit', options: out, budget: Math.round(budget), proteinTarget: Math.round(pTarget) };
}

// ---- "compose a meal for me from what's at home", per meal and per day ----
// Each meal's share of the day. A meal gets its share of what is left, counting only the meals still empty.
var MEAL_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
var MEAL_MAX = { breakfast: 0.4, lunch: 0.5, dinner: 0.45, snack: 0.12 };
// opts: {targets:{kcal,protein}, items: the day's eaten + planned items, meal}
// Returns {kcal, protein, kcalLeft} for this meal (what to add to it).
function mealBudget(opts) {
  var t = opts.targets || {}, meal = opts.meal, items = opts.items || [];
  var other = items.filter(function (e) { return e.meal !== meal; }), mine = items.filter(function (e) { return e.meal === meal; });
  var so = sumEntries(other), sm = sumEntries(mine);
  var kLeft = num_(t.kcal) - so.kcal, pLeft = Math.max(0, num_(t.protein) - so.protein);
  var used = {}; other.forEach(function (e) { used[e.meal] = 1; });
  var w = 0; Object.keys(MEAL_SHARE).forEach(function (k) { if (k === meal || !used[k]) w += MEAL_SHARE[k]; });
  var share = (MEAL_SHARE[meal] || 0.25) / Math.max(w, 0.01);
  var kcal = Math.min(kLeft * share, num_(t.kcal) * (MEAL_MAX[meal] || 0.4)) - sm.kcal;
  var protein = Math.min(pLeft * share, meal === 'snack' ? 20 : 45) - sm.protein;
  return { kcal: Math.round(Math.max(0, kcal)), protein: Math.round(Math.max(0, protein)), kcalLeft: Math.round(kLeft - sm.kcal) };
}
var BREAKFAST_P_ = /ביצ|חביתה|שקשוקה|יוגורט|קוטג|גבינ|לבן|חלב|טונה|סקיר|גבנ|אשל|ריקוטה|חומוס/;
var BREAKFAST_C_ = /לחם|פית|שיבולת|קוואקר|גרנולה|קורנפלקס|דגני|טורטי|קרקר|פריכי|לחמני|בייגל|כוסמין/;
var MAIN_C_ = /אורז|פסטה|ספגטי|תפוח אדמה|תפו״א|תפו"א|בטטה|קוסקוס|בורגול|קינואה|פתיתים|עדשים|שעועית|גרגרי|פירה|תירס|לחם|פית/;
function roundFood_(f, g) {
  var u = num_(f.unitG);
  if (u > 0 && u <= 60 && f.unit) { var st = u >= 40 ? 1 : 2, n = Math.max(1 / st, Math.round(g / u * st) / st); return Math.round(n * u * 10) / 10; }
  return roundG_(g);
}
function pickAt_(list, i) { return list.length ? list[((i % list.length) + list.length) % list.length] : null; }
// opts: {foods (array or map), pantryIds, isExcluded, meal, kcal, protein, seed}
// Returns {ok, reason?, items:[{id,name,grams,kcal,...}], totals, combos, skipped}
function composeMeal(opts) {
  var byId = {};
  if (Array.isArray(opts.foods)) opts.foods.forEach(function (f) { byId[String(f.id)] = f; }); else byId = opts.foods || {};
  var ex = opts.isExcluded || function () { return false; }, skipped = 0;
  var have = [];
  (opts.pantryIds || []).forEach(function (id) { var f = byId[String(id)]; if (!f || num_(f.kcal) <= 0) return; if (ex(f)) skipped++; else have.push(f); });
  if (!have.length) return { ok: false, reason: skipped ? 'all_excluded' : 'empty', items: [], skipped: skipped };
  var budget = num_(opts.kcal), pT = num_(opts.protein), meal = opts.meal || 'lunch', seed = Math.max(0, Math.floor(num_(opts.seed)));
  if (budget < 80) return { ok: false, reason: 'no_kcal', items: [], skipped: skipped };
  var roles = { protein: [], carb: [], veg: [], fruit: [], fat: [], other: [] };
  have.forEach(function (f) {
    var r = pantryRole_(f);
    // Yogurt, cottage and the like count as the protein of a breakfast or a snack even when they are light.
    if ((meal === 'breakfast' || meal === 'snack') && r === 'other' && BREAKFAST_P_.test(f.name) && num_(f.protein) >= 3) r = 'protein';
    roles[r].push(f);
  });
  if (meal === 'breakfast') {
    var bp = roles.protein.filter(function (f) { return BREAKFAST_P_.test(f.name); }), bc = roles.carb.filter(function (f) { return BREAKFAST_C_.test(f.name); });
    if (bp.length) roles.protein = bp;
    if (bc.length) roles.carb = bc;
  }
  var dens = function (a, b) { return b.protein / Math.max(b.kcal, 1) - a.protein / Math.max(a.kcal, 1); };
  var pref = function (re, want) { return function (a, b) { var x = re.test(a.name) === want ? 0 : 1, y = re.test(b.name) === want ? 0 : 1; return x - y || dens(a, b); }; };
  roles.protein.sort(meal === 'breakfast' ? pref(BREAKFAST_P_, true) : meal === 'snack' ? dens : pref(BREAKFAST_P_, false));
  roles.carb.sort(function (a, b) { var re = meal === 'breakfast' ? BREAKFAST_C_ : MAIN_C_; return (re.test(a.name) ? 0 : 1) - (re.test(b.name) ? 0 : 1); });
  var items = [], used = 0;
  var add = function (f, g) { if (!f || !(g > 0)) return false; var it = itemFor_(f, g); if (used + it.kcal > budget * 1.08 && items.length) return false; items.push(it); used += it.kcal; return true; };
  var combos = 1;
  if (meal === 'snack') {
    var light = roles.protein.filter(function (f) { return BREAKFAST_P_.test(f.name); });
    var pool = roles.fruit.concat(light, roles.fat.filter(function (f) { return num_(f.fat) < 80; }), roles.other, roles.carb);
    if (!pool.length) pool = roles.protein.concat(roles.veg);
    combos = pool.length;
    var s = pickAt_(pool, seed), cap = pantryRole_(s) === 'fat' ? 40 : 250;
    add(s, roundFood_(s, Math.min(budget / num_(s.kcal) * 100, cap)));
    var rest0 = budget - used;
    var pool2 = roles.fruit.concat(light);
    if (rest0 >= 70 && pool2.length) { var s2 = pickAt_(pool2, seed + 1); if (s2 !== s) add(s2, roundFood_(s2, Math.min(rest0 / num_(s2.kcal) * 100, 200))); }
  } else {
    var P = roles.protein, C = roles.carb, V = roles.veg;
    combos = Math.max(P.length, 1) * Math.max(C.length, 1) * Math.max(V.length, 1);
    var pi = seed % Math.max(P.length, 1), ci = (seed + Math.floor(seed / Math.max(P.length, 1))) % Math.max(C.length, 1);
    var main = P.length ? P[pi] : null;
    if (main) add(main, roundFood_(main, clamp_(Math.min(pT / Math.max(num_(main.protein), 0.1) * 100, budget * 0.55 / num_(main.kcal) * 100, num_(main.unitG) > 0 && num_(main.unitG) <= 60 && main.unit ? num_(main.unitG) * 4 : 350), Math.min(budget * 0.3 / num_(main.kcal) * 100, 120), 350)));
    var vg = meal === 'breakfast' ? 100 : 150;
    if (V.length) { var v = pickAt_(V, seed); add(v, roundFood_(v, Math.min(vg, Math.max(50, (budget - used) * 0.5 / num_(v.kcal) * 100)))); }
    if (C.length) {
      var c = C[ci], room = main ? Math.min(budget * 0.97 - used, budget * (meal === 'breakfast' ? 0.45 : 0.4)) : budget * 0.75 - used;
      if (room >= 50) add(c, roundFood_(c, Math.min(room / num_(c.kcal) * 100, 300)));
    }
    if (!main && !C.length) {
      var o = pickAt_(roles.other.concat(roles.fruit), seed);
      if (o) add(o, roundFood_(o, Math.min((budget - used) * 0.7 / num_(o.kcal) * 100, 300)));
    }
    var rest = budget - used;
    if (rest >= 70 && roles.fat.length) { var ft = pickAt_(roles.fat, seed), fcap = num_(ft.fat) >= 80 ? 10 : 30; add(ft, roundFood_(ft, Math.min(rest * 0.5 / num_(ft.kcal) * 100, fcap))); rest = budget - used; }
    if (rest >= 60 && roles.fruit.length && meal !== 'dinner') { var fr = pickAt_(roles.fruit, seed); add(fr, roundFood_(fr, Math.min(rest / num_(fr.kcal) * 100, 200))); }
  }
  if (!items.length) return { ok: false, reason: 'no_fit', items: [], skipped: skipped };
  return { ok: true, items: items, totals: sumEntries(items), combos: combos, skipped: skipped, budget: Math.round(budget), proteinTarget: Math.round(pT) };
}

// Plan vs actual. planned: items planned for dates (status '' = still planned, 'eaten' = done with "אכלתי").
// Counts only days up to today, because a future day can't be done yet.
function planProgress(planned, dates, today) {
  var total = 0, done = 0, kcalPlanned = 0, kcalDone = 0;
  (planned || []).forEach(function (p) {
    if (dates.indexOf(p.date) < 0 || p.date > today) return;
    total++; kcalPlanned += Number(p.kcal) || 0;
    if (p.status === 'eaten') { done++; kcalDone += Number(p.kcal) || 0; }
  });
  return { total: total, done: done, pct: total ? Math.round(done / total * 100) : 0, kcalPlanned: Math.round(kcalPlanned), kcalDone: Math.round(kcalDone) };
}
function pendingPlanned(planned, date) { return (planned || []).filter(function (p) { return p.date === date && p.status !== 'eaten'; }); }

function isValidEmail(e) { return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(String(e || '').trim()); }
function normEmail(e) { return String(e || '').trim().toLowerCase(); }

if (typeof module !== 'undefined') {
  module.exports = {
    APP_NAME: APP_NAME, MEALS: MEALS, WORKOUTS: WORKOUTS, workoutOf: workoutOf, ACTIVITY: ACTIVITY, GOALS: GOALS, calcBMR: calcBMR, calcTargets: calcTargets,
    nutrientsFor: nutrientsFor, sumEntries: sumEntries, byMeal: byMeal, toISO: toISO, fromISO: fromISO, addDays: addDays,
    weekStartOf: weekStartOf, weekDates: weekDates, normalizeHe: normalizeHe, searchFoods: searchFoods, parseFoods: parseFoods,
    weightTrend: weightTrend, coachTips: coachTips, EXCLUDE_PRESETS: EXCLUDE_PRESETS, makeExcluder: makeExcluder, produceGroup: produceGroup,
    portionsFor: portionsFor, dayScore: dayScore, motivationFor: motivationFor, MOTIVATION: MOTIVATION, pantryMeals: pantryMeals, composeMeal: composeMeal, mealBudget: mealBudget, pickFoodsFor: pickFoodsFor, dailyTip: dailyTip, planDayTotals: planDayTotals,
    weekSummary: weekSummary, planProgress: planProgress, pendingPlanned: pendingPlanned, isValidEmail: isValidEmail, normEmail: normEmail, defaultProfile: defaultProfile, hebDate: hebDate, DAY_SHORT: DAY_SHORT
  };
}


// Code.js: Apps Script server. Runs as the user who opens the app ("Execute as: User accessing").
// Script Properties (set by the app itself, never in the repo):
//   OWNER_EMAIL     the first person to open the app and press "this is me"
//   ALLOWED_EMAILS  comma-separated, the owner plus anyone the owner adds
//   SHEET_ID        the spreadsheet that holds everyone's data, created in the owner's Drive

// The install page (GitHub Pages). "Add to Home Screen" has to be done from there: iPhone can't read an icon from the app page itself.
var INSTALL_URL = 'https://shakedgarame.github.io/mimifit/';

var TABS = {
  profile: { name: 'פרופיל', cols: ['email', 'json', 'updatedAt'] },
  log: { name: 'יומן', cols: ['id', 'email', 'date', 'meal', 'time', 'foodId', 'name', 'grams', 'unit', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'createdAt'] },
  plan: { name: 'תכנון שבועי', cols: ['email', 'json', 'updatedAt'] },
  weight: { name: 'משקל', cols: ['email', 'date', 'kg'] },
  water: { name: 'מים', cols: ['email', 'date', 'ml'] },
  foods: { name: 'מאכלים שלי', cols: ['id', 'email', 'name', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'unit', 'unitG', 'shared', 'createdAt', 'barcode'] },
  notes: { name: 'הערות', cols: ['email', 'date', 'text', 'updatedAt'] },
  workouts: { name: 'אימונים', cols: ['email', 'date', 'type', 'updatedAt'] },
  // Meals planned for a specific date. They never count as eaten: "אכלתי" copies one into the log
  // (status 'eaten', logId = the log row), so the week can show how much of the plan was done.
  planned: { name: 'תכנון לפי תאריך', cols: ['id', 'email', 'date', 'meal', 'time', 'foodId', 'name', 'grams', 'unit', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'status', 'logId', 'createdAt'] }
};
var WORKOUT_TYPES = WORKOUTS.map(function (w) { return w.key; });

function props_() { return PropertiesService.getScriptProperties(); }
function me_() { return normEmail(Session.getActiveUser().getEmail()); }
function allowed_() {
  return String(props_().getProperty('ALLOWED_EMAILS') || '').split(',').map(normEmail).filter(Boolean);
}
function isOwner_(email) { return normEmail(props_().getProperty('OWNER_EMAIL')) === email && !!email; }

// Every api_ call starts here: returns the caller's email or throws.
function auth_() {
  var email = me_();
  if (!email) throw new Error('לא הצלחתי לזהות את חשבון הגוגל. צריך להיכנס עם חשבון גוגל.');
  if (allowed_().indexOf(email) < 0) throw new Error('לחשבון הזה אין גישה לאפליקציה.');
  return email;
}

function doGet(e) {
  var email = me_();
  var t;
  if (!props_().getProperty('OWNER_EMAIL')) t = HtmlService.createTemplateFromFile('Setup');
  else if (!email || allowed_().indexOf(email) < 0) { t = HtmlService.createTemplateFromFile('NoAccess'); }
  else t = HtmlService.createTemplateFromFile('Index');
  t.email = email;
  t.appName = APP_NAME;
  try { t.url = ScriptApp.getService().getUrl(); } catch (err) { t.url = ''; }
  var out = t.evaluate().setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  try { out.addMetaTag('apple-mobile-web-app-capable', 'yes'); } catch (err) {}
  try { out.addMetaTag('mobile-web-app-capable', 'yes'); } catch (err) {}
  try { out.setFaviconUrl(INSTALL_URL + 'icon-192.png'); } catch (err) {}
  return out;
}

// First visitor claims the app: creates the spreadsheet in their Drive and becomes the owner.
function api_claimOwner() {
  var email = me_();
  if (!email) throw new Error('צריך להיכנס עם חשבון גוגל.');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var p = props_();
    if (p.getProperty('OWNER_EMAIL')) {
      if (isOwner_(email)) return { ok: true };
      throw new Error('האפליקציה כבר הוגדרה לחשבון אחר.');
    }
    var ss = SpreadsheetApp.create(APP_NAME + ' - נתונים');
    Object.keys(TABS).forEach(function (k, i) {
      var sh = i === 0 ? ss.getSheets()[0].setName(TABS[k].name) : ss.insertSheet(TABS[k].name);
      sh.getRange(1, 1, 1, TABS[k].cols.length).setValues([TABS[k].cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
      sh.setRightToLeft(true);
    });
    p.setProperties({ OWNER_EMAIL: email, ALLOWED_EMAILS: email, SHEET_ID: ss.getId() });
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ---------- sheet helpers ----------
var ss_ = null;
function ss() {
  if (!ss_) {
    var id = props_().getProperty('SHEET_ID');
    if (!id) throw new Error('האפליקציה עוד לא הוגדרה.');
    try { ss_ = SpreadsheetApp.openById(id); } catch (err) {
      throw new Error('אין לחשבון הזה גישה לגיליון הנתונים בדרייב. מי שהגדיר את האפליקציה צריך לשתף איתו את הגיליון כעורך. (' + ((err && err.message) || err) + ')');
    }
  }
  return ss_;
}
function sheet_(key) {
  var def = TABS[key], sh = ss().getSheetByName(def.name);
  if (!sh) {
    sh = ss().insertSheet(def.name);
    sh.getRange(1, 1, 1, def.cols.length).setValues([def.cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function rows_(key) {
  var sh = sheet_(key), cols = TABS[key].cols, last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  return vals.map(function (r, i) {
    var o = { _row: i + 2 };
    cols.forEach(function (c, j) { o[c] = r[j] instanceof Date ? toISO(r[j]) : r[j]; });
    return o;
  });
}
function append_(key, obj) {
  var cols = TABS[key].cols;
  sheet_(key).appendRow(cols.map(function (c) { return obj[c] === undefined ? '' : obj[c]; }));
}
function writeRow_(key, rowNum, obj) {
  var cols = TABS[key].cols;
  sheet_(key).getRange(rowNum, 1, 1, cols.length).setValues([cols.map(function (c) { return obj[c] === undefined ? '' : obj[c]; })]);
}
function withLock_(fn) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function now_() { return Utilities.formatDate(new Date(), 'Asia/Jerusalem', "yyyy-MM-dd'T'HH:mm:ss"); }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd'); }
// Plain-text dates in the sheet, so Sheets never turns them into Date objects in another time zone.
function textDate_(s) { return "'" + s; }
function now_t_() { return textDate_(now_()); }
function cleanEntry_(e) {
  return {
    id: e.id, email: e.email, date: String(e.date), meal: e.meal, time: String(e.time || ''), foodId: String(e.foodId || ''),
    name: e.name, grams: Number(e.grams) || 0, unit: e.unit || '', kcal: Number(e.kcal) || 0, protein: Number(e.protein) || 0,
    carbs: Number(e.carbs) || 0, fat: Number(e.fat) || 0, fiber: Number(e.fiber) || 0, createdAt: e.createdAt
  };
}
// Text for a sheet cell. The leading apostrophe makes Sheets keep it as plain text, so a name like "1/2" never turns
// into a date and "=..." never runs as a formula. Sheets hides the apostrophe, so reads come back without it.
function str_(s, max) { var t = String(s === undefined || s === null ? '' : s).slice(0, max || 200); return t ? "'" + t : ''; }
function unq_(s) { return String(s === undefined || s === null ? '' : s).replace(/^'/, ''); }

// Whose data a read is for: the caller's own, or, for the owner only, any allowed user's (read-only).
function target_(me, asEmail) {
  var as = normEmail(asEmail);
  if (!as || as === me) return me;
  if (!isOwner_(me)) throw new Error('רק מי שהגדיר את האפליקציה יכול לצפות בנתונים של משתמשים אחרים.');
  if (allowed_().indexOf(as) < 0) throw new Error('המשתמש הזה לא ברשימה.');
  return as;
}

function rangeFor_(email, from, to) {
  var inRange = function (r) { return r.email === email && String(r.date) >= from && String(r.date) <= to; };
  return {
    log: rows_('log').filter(inRange).map(cleanEntry_),
    notes: rows_('notes').filter(inRange).map(function (r) { return { date: String(r.date), text: String(r.text) }; }),
    water: rows_('water').filter(inRange).map(function (r) { return { date: String(r.date), ml: Number(r.ml) }; }),
    workouts: rows_('workouts').filter(inRange).map(function (r) { return { date: String(r.date), type: String(r.type) }; }),
    planned: rows_('planned').filter(inRange).map(cleanPlanned_)
  };
}

// Owner only: names from each user's profile, so the users list shows who is who.
function userNames_() {
  var out = {};
  rows_('profile').forEach(function (r) { try { var n = JSON.parse(r.json).name; if (n) out[r.email] = String(n); } catch (e) {} });
  return out;
}

// ---------- API ----------
function api_bootstrap(dateStr, asEmail) {
  var me = auth_();
  var email = target_(me, asEmail);
  var date = dateStr || today_();
  var prof = rows_('profile').filter(function (r) { return r.email === email; })[0];
  var profile = prof ? JSON.parse(prof.json) : null;
  var plan = rows_('plan').filter(function (r) { return r.email === email; })[0];
  var from = addDays(date, -35);
  var log = rows_('log').filter(function (r) { return r.email === email; });
  var recent = log.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  var recentIds = [];
  recent.forEach(function (r) { if (r.foodId && recentIds.indexOf(String(r.foodId)) < 0 && recentIds.length < 40) recentIds.push(String(r.foodId)); });
  var foods = rows_('foods').filter(function (r) { return r.email === email || r.shared === true || r.shared === 'TRUE'; });
  var range = rangeFor_(email, from, '9999-12-31');
  return {
    email: me, viewing: email === me ? null : email, isOwner: isOwner_(me), appName: APP_NAME, version: APP_VERSION, today: today_(),
    users: isOwner_(me) ? allowed_() : null,
    userNames: isOwner_(me) ? userNames_() : null,
    profile: profile, plan: plan ? JSON.parse(plan.json) : {},
    log: range.log,
    recentIds: recentIds,
    weights: rows_('weight').filter(function (r) { return r.email === email; }).map(function (r) { return { date: String(r.date), kg: Number(r.kg) }; }),
    water: range.water,
    notes: range.notes,
    workouts: range.workouts,
    planned: range.planned,
    customFoods: foods.map(function (r) {
      return { id: String(r.id), name: r.name, kcal: +r.kcal, protein: +r.protein, carbs: +r.carbs, fat: +r.fat, fiber: +r.fiber, unit: r.unit, unitG: +r.unitG, barcode: unq_(r.barcode), custom: true, mine: r.email === email };
    }),
    foodsVersion: FOODS_VERSION
  };
}

function api_getRange(fromDate, toDate, asEmail) {
  var email = target_(auth_(), asEmail);
  return rangeFor_(email, String(fromDate), String(toDate));
}

function api_saveNote(date, text) {
  var email = auth_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('תאריך לא תקין');
  var t = String(text || '').slice(0, 2000);
  return withLock_(function () {
    var r = rows_('notes').filter(function (x) { return x.email === email && String(x.date) === date; })[0];
    if (!t.trim()) { if (r) sheet_('notes').deleteRow(r._row); return { ok: true }; }
    var o = { email: email, date: textDate_(date), text: str_(t, 2000), updatedAt: now_t_() };
    if (r) writeRow_('notes', r._row, o); else append_('notes', o);
    return { ok: true };
  });
}

function api_getFoods() { auth_(); return FOODS_DATA; }

function api_saveProfile(profile) {
  var email = auth_();
  var json = JSON.stringify(profile || {});
  if (json.length > 20000) throw new Error('הפרופיל גדול מדי.');
  return withLock_(function () {
    var r = rows_('profile').filter(function (x) { return x.email === email; })[0];
    var o = { email: email, json: "'" + json, updatedAt: now_t_() };
    if (r) writeRow_('profile', r._row, o); else append_('profile', o);
    return { ok: true };
  });
}

function entryFromClient_(email, e) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.date))) throw new Error('תאריך לא תקין');
  if (!/^(breakfast|lunch|dinner|snack)$/.test(String(e.meal))) throw new Error('ארוחה לא תקינה');
  return {
    id: e.id || Utilities.getUuid(), email: email, date: textDate_(e.date), meal: e.meal,
    time: textDate_(String(e.time || '').slice(0, 5)), foodId: str_(e.foodId, 40), name: str_(e.name, 120),
    grams: Number(e.grams) || 0, unit: str_(e.unit, 40),
    kcal: Number(e.kcal) || 0, protein: Number(e.protein) || 0, carbs: Number(e.carbs) || 0, fat: Number(e.fat) || 0, fiber: Number(e.fiber) || 0,
    createdAt: textDate_(unq_(e.createdAt) || now_())
  };
}

function api_addEntries(list) {
  var email = auth_();
  if (!list || !list.length) return [];
  if (list.length > 60) throw new Error('יותר מדי פריטים בבת אחת.');
  return withLock_(function () {
    var rows = list.map(function (e) { var x = entryFromClient_(email, e); x.id = Utilities.getUuid(); x.createdAt = now_t_(); return x; });
    var cols = TABS.log.cols, sh = sheet_('log');
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, cols.length).setValues(rows.map(function (o) { return cols.map(function (c) { return o[c]; }); }));
    return rows.map(function (r) { ['date', 'time', 'foodId', 'name', 'unit', 'createdAt'].forEach(function (k) { r[k] = unq_(r[k]); }); return cleanEntry_(r); });
  });
}

function api_updateEntry(e) {
  var email = auth_();
  return withLock_(function () {
    var r = rows_('log').filter(function (x) { return x.id === e.id && x.email === email; })[0];
    if (!r) throw new Error('הפריט לא נמצא.');
    var o = entryFromClient_(email, e); o.id = r.id; o.createdAt = textDate_(String(r.createdAt));
    writeRow_('log', r._row, o);
    return { ok: true };
  });
}

function api_deleteEntry(id) {
  var email = auth_();
  return withLock_(function () {
    var r = rows_('log').filter(function (x) { return x.id === id && x.email === email; })[0];
    if (r) sheet_('log').deleteRow(r._row);
    // An entry that came from the plan: the planned item goes back to "planned".
    var p = rows_('planned').filter(function (x) { return x.email === email && x.logId === id && id; })[0];
    if (p) { var o = plannedRow_(p); o.status = ''; o.logId = ''; writeRow_('planned', p._row, o); return { ok: true, replanned: String(p.id) }; }
    return { ok: true };
  });
}

// ---------- meals planned for a date ----------
function cleanPlanned_(r) { var e = cleanEntry_(r); e.status = String(r.status || ''); e.logId = String(r.logId || ''); return e; }
// A row read from the sheet, ready to write back (text cells keep their plain-text apostrophe).
function plannedRow_(r) {
  var o = {};
  TABS.planned.cols.forEach(function (c) { o[c] = r[c]; });
  ['date', 'time', 'createdAt'].forEach(function (k) { o[k] = textDate_(unq_(r[k])); });
  ['foodId', 'name', 'unit'].forEach(function (k) { o[k] = str_(unq_(r[k]), k === 'name' ? 120 : 40); });
  return o;
}
function api_addPlanned(list) {
  var email = auth_();
  if (!list || !list.length) return [];
  if (list.length > 80) throw new Error('יותר מדי פריטים בבת אחת.');
  return withLock_(function () {
    var rows = list.map(function (e) {
      var x = entryFromClient_(email, e); x.id = 'p' + Utilities.getUuid(); x.createdAt = now_t_(); x.status = ''; x.logId = ''; return x;
    });
    var cols = TABS.planned.cols, sh = sheet_('planned');
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, cols.length).setValues(rows.map(function (o) { return cols.map(function (c) { return o[c] === undefined ? '' : o[c]; }); }));
    return rows.map(function (r) { ['date', 'time', 'foodId', 'name', 'unit', 'createdAt'].forEach(function (k) { r[k] = unq_(r[k]); }); return cleanPlanned_(r); });
  });
}
function api_updatePlanned(e) {
  var email = auth_();
  return withLock_(function () {
    var r = rows_('planned').filter(function (x) { return x.id === e.id && x.email === email; })[0];
    if (!r) throw new Error('הפריט לא נמצא בתכנון.');
    var o = entryFromClient_(email, e); o.id = r.id; o.createdAt = textDate_(String(r.createdAt)); o.status = r.status || ''; o.logId = r.logId || '';
    writeRow_('planned', r._row, o);
    return { ok: true };
  });
}
function api_deletePlanned(ids) {
  var email = auth_();
  ids = [].concat(ids || []).map(String);
  return withLock_(function () {
    var rs = rows_('planned').filter(function (x) { return x.email === email && ids.indexOf(String(x.id)) >= 0; });
    rs.sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { sheet_('planned').deleteRow(r._row); });
    return { ok: true, deleted: rs.length };
  });
}
// "אכלתי": each planned item goes into the log with the amount the user confirmed, and is marked eaten.
// items: [{id, time, grams, unit, kcal, protein, carbs, fat, fiber}]
function api_eatPlanned(items) {
  var email = auth_();
  if (!items || !items.length) return { entries: [] };
  if (items.length > 40) throw new Error('יותר מדי פריטים בבת אחת.');
  var today = today_();
  return withLock_(function () {
    var all = rows_('planned').filter(function (x) { return x.email === email; });
    var out = [];
    items.forEach(function (it) {
      var r = all.filter(function (x) { return String(x.id) === String(it.id); })[0];
      if (!r) throw new Error('פריט מהתכנון לא נמצא. מרעננים ומנסים שוב.');
      if (r.status === 'eaten') return;
      if (String(r.date) > today) throw new Error('אי אפשר לסמן "אכלתי" על יום שעוד לא הגיע.');
      var e = entryFromClient_(email, {
        date: String(r.date), meal: r.meal, time: it.time || r.time, foodId: r.foodId, name: r.name,
        grams: it.grams !== undefined ? it.grams : r.grams, unit: it.unit !== undefined ? it.unit : r.unit,
        kcal: it.kcal !== undefined ? it.kcal : r.kcal, protein: it.protein !== undefined ? it.protein : r.protein,
        carbs: it.carbs !== undefined ? it.carbs : r.carbs, fat: it.fat !== undefined ? it.fat : r.fat, fiber: it.fiber !== undefined ? it.fiber : r.fiber
      });
      e.id = Utilities.getUuid(); e.createdAt = now_t_();
      append_('log', e);
      var o = plannedRow_(r); o.status = 'eaten'; o.logId = e.id; writeRow_('planned', r._row, o);
      ['date', 'time', 'foodId', 'name', 'unit', 'createdAt'].forEach(function (k) { e[k] = unq_(e[k]); });
      out.push({ plannedId: String(r.id), entry: cleanEntry_(e) });
    });
    return { entries: out };
  });
}

function api_savePlan(plan) {
  var email = auth_();
  var json = JSON.stringify(plan || {});
  if (json.length > 45000) throw new Error('התכנון גדול מדי.');
  return withLock_(function () {
    var r = rows_('plan').filter(function (x) { return x.email === email; })[0];
    var o = { email: email, json: "'" + json, updatedAt: now_t_() };
    if (r) writeRow_('plan', r._row, o); else append_('plan', o);
    return { ok: true };
  });
}

function upsertByDate_(key, email, date, field, value) {
  return withLock_(function () {
    var r = rows_(key).filter(function (x) { return x.email === email && String(x.date) === date; })[0];
    var o = { email: email, date: textDate_(date) }; o[field] = value;
    if (value === null) { if (r) sheet_(key).deleteRow(r._row); return { ok: true }; }
    if (r) writeRow_(key, r._row, o); else append_(key, o);
    return { ok: true };
  });
}

function api_logWeight(date, kg) {
  var email = auth_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('תאריך לא תקין');
  var v = kg === null ? null : Number(kg);
  if (v !== null && !(v > 20 && v < 400)) throw new Error('משקל לא תקין');
  return upsertByDate_('weight', email, date, 'kg', v);
}

function api_setWater(date, ml) {
  var email = auth_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('תאריך לא תקין');
  return upsertByDate_('water', email, date, 'ml', Math.max(0, Math.min(10000, Number(ml) || 0)));
}

// A workout done on a date (type from WORKOUT_TYPES), or type '' to clear it.
function api_setWorkout(date, type) {
  var email = auth_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('תאריך לא תקין');
  var t = String(type || '');
  if (t && WORKOUT_TYPES.indexOf(t) < 0) throw new Error('סוג אימון לא תקין');
  return withLock_(function () {
    var r = rows_('workouts').filter(function (x) { return x.email === email && String(x.date) === date; })[0];
    if (!t) { if (r) sheet_('workouts').deleteRow(r._row); return { ok: true }; }
    var o = { email: email, date: textDate_(date), type: t, updatedAt: now_t_() };
    if (r) writeRow_('workouts', r._row, o); else append_('workouts', o);
    return { ok: true };
  });
}

function api_addFood(f) {
  var email = auth_();
  if (!f || !String(f.name || '').trim()) throw new Error('צריך שם למאכל.');
  var o = {
    id: 'u' + Utilities.getUuid().slice(0, 8), email: email, name: str_(String(f.name).trim(), 80),
    kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0, carbs: Number(f.carbs) || 0, fat: Number(f.fat) || 0, fiber: Number(f.fiber) || 0,
    unit: str_(f.unit, 30), unitG: Number(f.unitG) || 0, shared: !!f.shared, createdAt: now_t_(),
    barcode: /^\d{6,14}$/.test(String(f.barcode || '')) ? textDate_(String(f.barcode)) : ''
  };
  withLock_(function () { append_('foods', o); });
  return { id: o.id, name: unq_(o.name), kcal: o.kcal, protein: o.protein, carbs: o.carbs, fat: o.fat, fiber: o.fiber, unit: unq_(o.unit), unitG: o.unitG, barcode: unq_(o.barcode), custom: true, mine: true };
}

function api_deleteFood(id) {
  var email = auth_();
  return withLock_(function () {
    var r = rows_('foods').filter(function (x) { return String(x.id) === String(id) && x.email === email; })[0];
    if (r) sheet_('foods').deleteRow(r._row);
    return { ok: true };
  });
}

// ---------- users (owner only) ----------
function api_addUser(email) {
  var me = auth_();
  if (!isOwner_(me)) throw new Error('רק מי שהגדיר את האפליקציה יכול להוסיף משתמשים.');
  var e = normEmail(email);
  if (!isValidEmail(e)) throw new Error('כתובת המייל לא תקינה.');
  var list = withLock_(function () {
    var l = allowed_();
    if (l.indexOf(e) < 0) l.push(e);
    props_().setProperty('ALLOWED_EMAILS', l.join(','));
    return l;
  });
  // The new user reads and writes the sheet as themselves, so they need edit access to it.
  // If Google refuses to share it from here, the user is still on the list and the owner shares the sheet by hand.
  var shared = true, error = '', url = '';
  try { url = ss().getUrl(); } catch (err) {}
  try { ss().addEditor(e); } catch (err) { shared = false; error = String((err && err.message) || err); }
  return { users: list, shared: shared, sheetUrl: url, error: error };
}

function api_removeUser(email) {
  var me = auth_();
  if (!isOwner_(me)) throw new Error('רק מי שהגדיר את האפליקציה יכול להסיר משתמשים.');
  var e = normEmail(email);
  if (e === me) throw new Error('אי אפשר להסיר את עצמך.');
  var list = withLock_(function () {
    var l = allowed_().filter(function (x) { return x !== e; });
    props_().setProperty('ALLOWED_EMAILS', l.join(','));
    return l;
  });
  // App access is already gone. If Google won't remove the sheet sharing from here, the owner is told to do it by hand.
  var unshared = true, url = '';
  try { url = ss().getUrl(); } catch (err) {}
  try { ss().removeEditor(e); } catch (err) { unshared = false; }
  return { users: list, unshared: unshared, sheetUrl: url };
}

function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }
