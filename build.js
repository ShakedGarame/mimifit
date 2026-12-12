// Builds dist/apps-script (what gets pushed to Apps Script), dist/preview.html (local preview with fake data)
// and docs/ (the home-screen launcher served by GitHub Pages).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = __dirname;
const rd = p => fs.readFileSync(path.join(root, p), 'utf8');
const cfg = JSON.parse(rd('deploy.config.json'));
const lib = rd('src/Lib.js');
const appName = (lib.match(/var APP_NAME = '([^']+)'/) || [])[1];

// foods: TSV -> compact "id|name|kcal|p|c|f|fiber|unit|unitG|cat|curated" lines
const trim = v => String(v).replace(/\.0$/, '');
const foodLines = rd('data/foods.tsv').split('\n').slice(1).filter(Boolean).map(l => {
  const c = l.split('\t');
  return [c[0], c[1], trim(c[2]), trim(c[3]), trim(c[4]), trim(c[5]), trim(c[6]), c[7], c[8], c[9], c[10]].join('|');
}).join('\n');
const foodsVersion = crypto.createHash('sha1').update(foodLines).digest('hex').slice(0, 10);
const foodsGs = 'var FOODS_VERSION = ' + JSON.stringify(foodsVersion) + ';\nvar FOODS_DATA = ' + JSON.stringify(foodLines) + ';\n';

const logo = '<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2e9c6f"/><stop offset="1" stop-color="#17634a"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#lg)"/><circle cx="32" cy="32" r="17" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="4.2"/><path d="M32 15a17 17 0 1 1-17 17" fill="none" stroke="#ff8a3d" stroke-width="4.2" stroke-linecap="round"/><path d="M24.5 40.5c-1-8 4-14.5 15.5-16.5c1 9-4.5 15.5-15.5 16.5z" fill="#fff"/><path d="M26 39l11-11" stroke="#2e9c6f" stroke-width="1.3" stroke-linecap="round"/></svg>';
const index = rd('src/Index.html').replace('<!--LIB-->', () => '<script>\n' + lib + '\n</script>');

const as = path.join(root, 'dist', 'apps-script'); fs.mkdirSync(as, { recursive: true });
fs.writeFileSync(path.join(as, 'Code.gs'), lib + '\n\n' + rd('src/Code.js'));
fs.writeFileSync(path.join(as, 'Foods.gs'), foodsGs);
fs.writeFileSync(path.join(as, 'Index.html'), index);
fs.writeFileSync(path.join(as, 'Setup.html'), rd('src/Setup.html').replace('<!--LOGO-->', logo));
fs.writeFileSync(path.join(as, 'NoAccess.html'), rd('src/NoAccess.html').replace('<!--LOGO-->', logo));
fs.copyFileSync(path.join(root, 'appsscript.json'), path.join(as, 'appsscript.json'));
// committed copy, so the files can be pasted into the Apps Script editor straight from GitHub
const asCopy = path.join(root, 'apps-script'); fs.mkdirSync(asCopy, { recursive: true });
for (const f of fs.readdirSync(as)) fs.copyFileSync(path.join(as, f), path.join(asCopy, f));

// preview: fake server + all foods inline
const mock = rd('tests/mock.js').replace('__FOODS__', () => JSON.stringify(foodLines)).replace('__FOODS_VERSION__', foodsVersion);
const previewHead = '<title>' + appName + ' · תצוגה מקדימה</title>\n<meta name="claude:search" content="תצוגה מקדימה של אפליקציית תזונה וכושר אישית בעברית, עם נתוני דוגמה. רושמים ארוחות, רואים טבעת קלוריות וחלבון, מתכננים שבוע, עוקבים אחרי משקל ומקבלים טיפים. מעקב קלוריות, יומן אוכל.">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n';
const previewNote = '<div style="background:#fff1e6;color:#7a3e12;text-align:center;font-size:13px;padding:6px 10px">תצוגה מקדימה עם נתוני דוגמה. שום דבר לא נשמר.</div>\n';
fs.writeFileSync(path.join(root, 'dist', 'preview.html'), index.replace('<meta charset="utf-8">', m => m + '\n' + previewHead).replace('<body>', b => b + '\n' + previewNote).replace('<script>\n' + lib, () => '<script>\n' + mock + '\n</script>\n<script>\n' + lib));

// launcher (GitHub Pages from /docs)
const docs = path.join(root, 'docs'); fs.mkdirSync(docs, { recursive: true });
for (const f of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png']) fs.copyFileSync(path.join(root, 'assets', f), path.join(docs, f));
fs.writeFileSync(path.join(docs, 'index.html'), rd('launcher/index.html').split('__APP_NAME__').join(appName).replace('__EXEC_URL__', cfg.execUrl || ''));
fs.writeFileSync(path.join(docs, 'manifest.webmanifest'), rd('launcher/manifest.webmanifest').split('__APP_NAME__').join(appName));
fs.writeFileSync(path.join(docs, '.nojekyll'), '');
console.log('built: dist/apps-script (' + fs.readdirSync(as).join(', ') + '), dist/preview.html, docs/ · foods ' + foodsVersion + ' · ' + Math.round(foodsGs.length / 1024) + ' KB');
