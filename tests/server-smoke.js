// Runs the built Code.gs against fake Apps Script services: node tests/server-smoke.js dist/apps-script
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2];
let user = 'owner@x.com'; const props = {};
function makeSheet(name) {
  const data = [];
  return { name, data, getName: () => name, setName(n) { this.name = n; return this; },
    getRange(r, c, nr, nc) { const self = this; return {
      setValues(v) { for (let i = 0; i < v.length; i++) data[r - 1 + i] = v[i].slice(); return this; },
      getValues() { return data.slice(r - 1, r - 1 + nr).map(x => x.map(v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v)); },
      setFontWeight() { return this; } }; },
    getLastRow: () => data.length, appendRow(row) { data.push(row.slice()); }, deleteRow(n) { data.splice(n - 1, 1); },
    setFrozenRows() {}, setRightToLeft() {} };
}
const ss = { sheets: [makeSheet('Sheet1')], editors: [], getSheets() { return this.sheets; }, getId: () => 'SID',
  insertSheet(n) { const s = makeSheet(n); this.sheets.push(s); return s; }, getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; },
  addEditor(e) { if (this.failShare) throw new Error('No permission to share'); this.editors.push(e); }, removeEditor() {}, getUrl: () => 'https://sheet' };
let uuid = 0;
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, setProperties: o => Object.assign(props, o) }) },
  Session: { getActiveUser: () => ({ getEmail: () => user }) },
  SpreadsheetApp: { create: () => ss, openById: () => ss },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { getUuid: () => 'uuid-' + (++uuid) + '-xxxxxxxx', formatDate: (d, tz, f) => f.indexOf('HH') > 0 ? '2026-12-12T18:00:00' : '2026-12-12' },
  HtmlService: { createTemplateFromFile: n => ({ evaluate() { return { setTitle() { return this; }, addMetaTag() { return this; }, setXFrameOptionsMode() { return this; }, file: n }; } }), XFrameOptionsMode: { DEFAULT: 1 } },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://exec' }) }, console
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(dir + '/Code.gs', 'utf8') + '\n' + fs.readFileSync(dir + '/Foods.gs', 'utf8'), ctx);
const r = c => vm.runInContext(c, ctx);
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
ok(r('doGet({})').file === 'Setup', 'setup page before owner');
r('api_claimOwner()');
ok(props.OWNER_EMAIL === 'owner@x.com' && props.SHEET_ID === 'SID', 'owner claimed');
ok(r('doGet({})').file === 'Index', 'owner gets app');
r(`api_saveProfile({sex:'male',age:30,weightKg:80,heightCm:178})`);
const added = r(`api_addEntries([{date:'2026-12-12',meal:'lunch',time:'13:00',foodId:'825',name:'חזה',grams:120,kcal:211,protein:39.6}])`);
ok(added[0].id && added[0].date === '2026-12-12' && added[0].time === '13:00', 'entry added');
r(`api_updateEntry(Object.assign(${JSON.stringify(added[0])},{grams:150}))`);
r(`api_logWeight('2026-12-12',80.5)`); r(`api_setWater('2026-12-12',750)`); r(`api_setWater('2026-12-12',1000)`);
r(`api_savePlan({'0':{breakfast:{time:'08:00',items:[]}}})`);
const f = r(`api_addFood({name:'=HACK',kcal:100,shared:true})`);
ok(f.name === '=HACK' && ss.getSheetByName('מאכלים שלי').data[1][2] === "'=HACK", 'formula-looking name stored as plain text');
ok(ss.getSheetByName('יומן').data[1].filter(v => typeof v === 'string' && v[0] !== "'" && v !== '' && !/@/.test(v) && v !== 'lunch' && !/^uuid/.test(v)).length === 0, 'every text cell in the log is stored as plain text');
r(`api_setWorkout('2026-12-12','strength')`); r(`api_setWorkout('2026-12-12','cardio')`);
let threw = false; try { r(`api_setWorkout('2026-12-12','=bad')`); } catch (e) { threw = true; } ok(threw, 'bad workout type rejected');
let b = r(`api_bootstrap('2026-12-12')`);
ok(b.workouts.length === 1 && b.workouts[0].type === 'cardio', 'workout upsert');
ok(b.profile.age === 30 && b.log.length === 1 && b.log[0].grams === 150 && b.weights[0].kg === 80.5 && b.water.length === 1 && b.water[0].ml === 1000 && b.customFoods.length === 1 && b.isOwner && b.users.length === 1 && b.recentIds[0] === '825', 'bootstrap has everything');
ok(r('api_getFoods()').split('\n').length > 4000, 'foods served');
const bf = r(`api_addFood({name:'חטיף',kcal:360,protein:33,barcode:'7290012345678'})`);
const bad = r(`api_addFood({name:'x',kcal:1,barcode:'=1+1'})`);
ok(bf.barcode === '7290012345678' && bad.barcode === '' && ss.getSheetByName('מאכלים שלי').data[2][12] === "'7290012345678", 'barcode saved as text, junk barcode dropped');
ok(r(`api_bootstrap('2026-12-12')`).customFoods.some(x => x.barcode === '7290012345678'), 'barcode comes back with my foods');
r(`api_saveProfile({sex:'male',age:30,weightKg:80,heightCm:178,excludes:{presets:['dairy'],words:['פטריות']},pantry:['825','2721']})`);
const pb = r(`api_bootstrap('2026-12-12')`).profile;
ok(pb.excludes.presets[0] === 'dairy' && pb.pantry.length === 2, 'exclusions and the list at home are kept in the profile');
// meals planned for a date
const pl = r(`api_addPlanned([{date:'2026-12-12',meal:'dinner',time:'19:00',foodId:'1298',name:'סלמון',grams:150,kcal:246,protein:39.8},{date:'2026-12-14',meal:'lunch',time:'13:00',foodId:'825',name:'עוף',grams:120,kcal:211,protein:39.6},{date:'2026-12-12',meal:'snack',time:'16:00',foodId:'9',name:'תפוח',grams:150,kcal:78,protein:0.4}])`);
ok(pl.length === 3 && pl[0].status === '' && /^p/.test(pl[0].id) && pl[1].date === '2026-12-14', 'planned items added, future date allowed');
let pb2 = r(`api_bootstrap('2026-12-12')`);
ok(pb2.planned.length === 3 && pb2.log.length === 1, 'planned come back separately and are not in the log');
threw = false; try { r(`api_eatPlanned([{id:'${pl[1].id}'}])`); } catch (e) { threw = true; } ok(threw, 'cannot mark a future day as eaten');
const eat = r(`api_eatPlanned([{id:'${pl[0].id}',grams:200,kcal:328,protein:53}])`);
pb2 = r(`api_bootstrap('2026-12-12')`);
ok(eat.entries.length === 1 && pb2.log.length === 2 && pb2.log.some(e => e.grams === 200 && e.kcal === 328 && e.meal === 'dinner'), 'eaten with the edited amount goes into the log');
ok(pb2.planned.find(p => p.id === pl[0].id).status === 'eaten' && pb2.planned.find(p => p.id === pl[0].id).logId === eat.entries[0].entry.id, 'planned item marked eaten and linked');
ok(r(`api_eatPlanned([{id:'${pl[0].id}'}])`).entries.length === 0, 'eating twice does nothing');
const dr = r(`api_deleteEntry('${eat.entries[0].entry.id}')`);
pb2 = r(`api_bootstrap('2026-12-12')`);
ok(dr.replanned === pl[0].id && pb2.planned.find(p => p.id === pl[0].id).status === '' && pb2.log.length === 1, 'deleting the eaten entry puts it back in the plan');
r(`api_updatePlanned(Object.assign(${JSON.stringify(pl[2])},{grams:200,kcal:104}))`);
ok(r(`api_bootstrap('2026-12-12')`).planned.find(p => p.id === pl[2].id).grams === 200, 'planned item updated');
r(`api_deletePlanned(['${pl[2].id}'])`);
ok(r(`api_bootstrap('2026-12-12')`).planned.length === 2, 'planned item deleted');
ok(ss.getSheetByName('תכנון לפי תאריך').data[1].filter(v => typeof v === 'string' && v !== '' && v[0] !== "'" && !/@/.test(v) && !/^(dinner|lunch|snack|breakfast|eaten)$/.test(v) && !/^p?uuid/.test(v)).length === 0, 'planned text cells stored as plain text');
user = 'wife@x.com';
ok(r('doGet({})').file === 'NoAccess', 'wife blocked before added');
threw = false; try { r('api_bootstrap()'); } catch (e) { threw = true; } ok(threw, 'api blocked for unknown user');
user = 'owner@x.com'; let au = r(`api_addUser('Wife@X.com')`); ok(ss.editors[0] === 'wife@x.com' && props.ALLOWED_EMAILS === 'owner@x.com,wife@x.com', 'wife added + sheet shared');
ok(au.shared === true && au.users.length === 2, 'add reports shared');
ss.failShare = true; au = r(`api_addUser('third@x.com')`); ss.failShare = false;
ok(au.shared === false && au.sheetUrl === 'https://sheet' && /permission/.test(au.error) && props.ALLOWED_EMAILS.indexOf('third@x.com') >= 0, 'share refused: user kept, owner told to share by hand');
const rm = r(`api_removeUser('third@x.com')`); ok(rm.unshared === true && rm.users.indexOf('third@x.com') < 0 && props.ALLOWED_EMAILS.indexOf('third@x.com') < 0, 'remove blocks app access and unshares');
user = 'wife@x.com';
b = r(`api_bootstrap('2026-12-12')`);
ok(b.profile === null && b.log.length === 0 && b.planned.length === 0 && !b.isOwner && b.users === null && b.customFoods.length === 1, 'wife sees only her data (+ shared food)');
threw = false; try { r(`api_addUser('x@y.com')`); } catch (e) { threw = true; } ok(threw, 'only owner adds users');
threw = false; try { r(`api_deleteEntry('${added[0].id}')`); } catch (e) {} 
user = 'owner@x.com'; ok(r(`api_bootstrap('2026-12-12')`).log.length === 1, "wife can't delete owner's entry");
// notes + admin view
user = 'wife@x.com';
r(`api_saveProfile({name:'W',sex:'female',age:30,weightKg:60,heightCm:165,activity:'light',goal:'maintain',rate:300})`);
r(`api_addEntries([{date:'2026-12-11',meal:'lunch',time:'12:00',foodId:'1',name:'Rice',grams:100,kcal:130,protein:3,carbs:28,fat:0,fiber:0}])`);
r(`api_saveNote('2026-12-11','=bad first line\\nsecond')`);
b = r(`api_bootstrap('2026-12-12')`);
ok(b.notes.length === 1 && b.notes[0].date === '2026-12-11' && b.viewing === null, 'wife note saved');
threw = false; try { r(`api_bootstrap('2026-12-12','owner@x.com')`); } catch (e) { threw = true; } ok(threw, 'non-owner cannot view others');
threw = false; try { r(`api_getRange('2026-12-01','2026-12-31','owner@x.com')`); } catch (e) { threw = true; } ok(threw, 'non-owner cannot read range of others');
user = 'owner@x.com';
b = r(`api_bootstrap('2026-12-12','wife@x.com')`);
ok(b.viewing === 'wife@x.com' && b.email === 'owner@x.com' && b.profile.name === 'W' && b.log.length === 1 && b.notes.length === 1 && b.userNames['wife@x.com'] === 'W', 'owner views wife data');
let rg = r(`api_getRange('2026-12-10','2026-12-11','wife@x.com')`);
ok(rg.log.length === 1 && rg.notes.length === 1 && rg.log[0].name === 'Rice', 'owner range for wife');
ok(r(`api_bootstrap('2026-12-12')`).log.length === 1 && r(`api_bootstrap('2026-12-12')`).notes.length === 0, 'owner own data separate');
threw = false; try { r(`api_bootstrap('2026-12-12','stranger@x.com')`); } catch (e) { threw = true; } ok(threw, 'owner cannot view a user not in the list');
r(`api_saveNote('2026-12-12','owner note')`); r(`api_saveNote('2026-12-12','owner note 2')`);
ok(r(`api_bootstrap('2026-12-12')`).notes.length === 1 && r(`api_bootstrap('2026-12-12')`).notes[0].text === 'owner note 2', 'note upsert');
r(`api_saveNote('2026-12-12','  ')`); ok(r(`api_bootstrap('2026-12-12')`).notes.length === 0, 'empty note deletes');
r(`api_deleteEntry('${added[0].id}')`); ok(r(`api_bootstrap('2026-12-12')`).log.length === 0, 'owner deletes own entry');
r(`api_logWeight('2026-12-12',null)`); ok(r(`api_bootstrap('2026-12-12')`).weights.length === 0, 'weight deleted');
