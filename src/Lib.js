// Lib.js: pure logic shared by the server (Apps Script), the page and the node tests.
// No Google APIs here. Every number rule comes from the approved plan (see docs/plan.md).

var APP_NAME = 'מימיפיט';
var APP_VERSION = '1.2.0';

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
function pickFoodsFor(foods, nutrient, gap, kcalLeft, n) {
  var cands = foods.filter(function (f) { return f.curated && f.unitG > 0 && num_(f[nutrient]) > 0 && !/יבש|לא מבושל|אבקת/.test(f.name); }).map(function (f) {
    var nn = nutrientsFor(f, f.unitG);
    return { f: f, portion: nn, density: nn[nutrient] / Math.max(nn.kcal, 1) };
  }).filter(function (x) {
    return x.portion[nutrient] >= (nutrient === 'fiber' ? 2 : 8) && x.portion.kcal <= Math.max(kcalLeft, 150) && x.portion.kcal >= 20;
  });
  cands.sort(function (a, b) { return b.density - a.density; });
  var out = [], cats = {};
  for (var i = 0; i < cands.length && out.length < (n || 3); i++) {
    var c = cands[i];
    if (cats[c.f.cat] >= 1) continue;
    cats[c.f.cat] = (cats[c.f.cat] || 0) + 1;
    out.push({ id: c.f.id, name: c.f.name, unit: c.f.unit, grams: c.f.unitG, amount: c.portion[nutrient], kcal: c.portion.kcal });
  }
  return out;
}

// ctx: {totals, targets, entries, waterMl, hour, foods, date}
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
    var picks = ctx.foods ? pickFoodsFor(ctx.foods, 'protein', pGap, kcalLeft, 3) : [];
    tips.push({ level: 'action', text: 'חסרים עוד ' + Math.round(pGap) + ' גרם חלבון היום.', picks: picks, nutrient: 'protein' });
  } else if (pGap <= 0 && s.protein > 0) {
    tips.push({ level: 'good', text: 'עמדת ביעד החלבון. כל הכבוד!' });
  }

  MEALS.slice(0, 3).forEach(function (m) {
    var items = meals[m.key];
    if (!items.length) return;
    var p = sumEntries(items).protein;
    if (p < 15) tips.push({ level: 'info', text: 'בארוחת ה' + m.label + ' היו רק ' + Math.round(p) + ' גרם חלבון. בפעם הבאה אפשר להוסיף ביצה, קוטג\' או יוגורט.' });
  });

  if (hour >= 17 && s.fiber < t.fiber * 0.5) {
    var fp = ctx.foods ? pickFoodsFor(ctx.foods, 'fiber', t.fiber - s.fiber, kcalLeft, 3) : [];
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

function isValidEmail(e) { return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(String(e || '').trim()); }
function normEmail(e) { return String(e || '').trim().toLowerCase(); }

if (typeof module !== 'undefined') {
  module.exports = {
    APP_NAME: APP_NAME, MEALS: MEALS, WORKOUTS: WORKOUTS, workoutOf: workoutOf, ACTIVITY: ACTIVITY, GOALS: GOALS, calcBMR: calcBMR, calcTargets: calcTargets,
    nutrientsFor: nutrientsFor, sumEntries: sumEntries, byMeal: byMeal, toISO: toISO, fromISO: fromISO, addDays: addDays,
    weekStartOf: weekStartOf, weekDates: weekDates, normalizeHe: normalizeHe, searchFoods: searchFoods, parseFoods: parseFoods,
    weightTrend: weightTrend, coachTips: coachTips, pickFoodsFor: pickFoodsFor, dailyTip: dailyTip, planDayTotals: planDayTotals,
    weekSummary: weekSummary, isValidEmail: isValidEmail, normEmail: normEmail, defaultProfile: defaultProfile, hebDate: hebDate, DAY_SHORT: DAY_SHORT
  };
}
