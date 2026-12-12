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
