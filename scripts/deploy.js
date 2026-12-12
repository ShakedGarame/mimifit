#!/usr/bin/env node
// Deploys MimiFit to Google Apps Script with clasp, keeping the live web-app URL.
// Adapted from the Aderet desk deploy script; also handles the very first deploy of an empty project.
//
//   npm run deploy           build → push → new version on the existing live deployment
//   npm run deploy:dev       build → push only (updates the /dev URL, live users see nothing)
//   npm run deploy:check     build → compare with what is in Apps Script now, change nothing
//
// Flags: --force  create a new version even if the live deployment already has this code.
//
// Credentials: locally, `npx clasp login` once (writes ~/.clasprc.json).
// In CI, the CLASPRC_JSON env var holds that file's contents (GitHub secret); it is written
// to a temp file for the run and deleted afterwards. Never commit .clasprc.json.
//
// Config (deploy.config.json, overridable by env): SCRIPT_ID, DEPLOYMENT_ID.
// When no deployment id is set, the single versioned (non-@HEAD) deployment is used;
// if there are several, the script stops and lists them.
//
// The files listed in deploy.config.json (including appsscript.json, which holds the web-app
// settings "execute as the user accessing" and "anyone with a Google account") are replaced;
// any other file in the project is kept. On the first deploy, missing files are created and,
// if no versioned deployment exists yet, one is created and its URL printed.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
// realpath: on macOS os.tmpdir() is under /var → /private/var, and clasp refuses symlinked project dirs.
const TMP = fs.realpathSync(os.tmpdir());
const DIST = path.join(ROOT, 'dist', 'apps-script');
const args = new Set(process.argv.slice(2));
const MODE = args.has('--check') ? 'check' : args.has('--push-only') ? 'push' : 'deploy';
const FORCE = args.has('--force');

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'deploy.config.json'), 'utf8'));
const SCRIPT_ID = process.env.SCRIPT_ID || config.scriptId;
const FILES = config.files;
let deploymentId = process.env.DEPLOYMENT_ID || config.deploymentId || '';

const tmpDirs = [];
let authFile = null;

function fail(msg) {
  console.error('\n✖ ' + msg);
  process.exitCode = 1;
  throw Object.assign(new Error(msg), { handled: true });
}

function claspBin() {
  if (process.env.CLASP_BIN) return process.env.CLASP_BIN; // tests use a fake clasp
  const bin = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'clasp.cmd' : 'clasp');
  if (!fs.existsSync(bin)) fail('clasp is not installed. Run `npm install` (or `npm ci`) first.');
  return bin;
}

// Runs clasp inside a project dir (one that holds its own .clasp.json).
function clasp(projectDir, cmdArgs, { json = false } = {}) {
  const global = ['-P', projectDir];
  if (authFile) global.push('-A', authFile);
  if (json) global.push('--json');
  const res = spawnSync(claspBin(), [...global, ...cmdArgs], {
    cwd: projectDir, encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) fail(`Could not run clasp: ${res.error.message}`);
  const out = (res.stdout || '').trim(), err = (res.stderr || '').trim();
  if (res.status !== 0) {
    const detail = [out, err].filter(Boolean).join('\n');
    let hint = '';
    if (/User has not enabled the Apps Script API/i.test(detail)) hint = '\nEnable it at https://script.google.com/home/usersettings (with the account that owns the script).';
    else if (/\b(403|404)\b|PERMISSION_DENIED|not found|does not have permission|caller does not have/i.test(detail)) hint = '\nThe saved login cannot open the MimiFit script. Log in (`npx clasp login`) with the Google account that owns the script and update the CLASPRC_JSON secret.';
    else if (/invalid_grant|invalid_client|No credentials|not logged in|login/i.test(detail)) hint = '\nThe saved login is missing or expired: run `npx clasp login` again (and update the CLASPRC_JSON secret for CI).';
    fail(`clasp ${cmdArgs[0]} failed:\n${detail}${hint}`);
  }
  if (!json) return out;
  const start = out.search(/[[{]/);
  try { return JSON.parse(out.slice(start)); } catch (e) { fail(`Could not read clasp ${cmdArgs[0]} output:\n${out}`); }
}

function makeProjectDir(label) {
  const dir = fs.mkdtempSync(path.join(TMP, `mimifit-${label}-`));
  tmpDirs.push(dir);
  fs.writeFileSync(path.join(dir, '.clasp.json'), JSON.stringify({
    scriptId: SCRIPT_ID, scriptExtensions: ['.gs', '.js'], htmlExtensions: ['.html'], jsonExtensions: ['.json'],
  }, null, 2));
  return dir;
}

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listFiles(p, base);
    const rel = path.relative(base, p);
    return rel === '.clasp.json' ? [] : [rel];
  });
}

const norm = s => s.replace(/\r\n/g, '\n').replace(/\s+$/, '');
const sameAsDist = (dir, f) => fs.existsSync(path.join(dir, f)) &&
  norm(fs.readFileSync(path.join(dir, f), 'utf8')) === norm(fs.readFileSync(path.join(DIST, f), 'utf8'));

function gitDescription() {
  if (process.env.DEPLOY_DESCRIPTION) return process.env.DEPLOY_DESCRIPTION.slice(0, 100);
  const git = a => (spawnSync('git', ['-c', 'safe.directory=*', ...a], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim();
  const sha = git(['rev-parse', '--short', 'HEAD']), subject = git(['log', '-1', '--format=%s']);
  return (`auto: ${sha} ${subject}`).slice(0, 100);
}

function main() {
  if (!SCRIPT_ID) fail('No script id (deploy.config.json "scriptId" or SCRIPT_ID).');

  if (process.env.CLASPRC_JSON) {
    try { JSON.parse(process.env.CLASPRC_JSON); } catch (e) { fail('CLASPRC_JSON is not valid JSON. Paste the whole contents of ~/.clasprc.json into the secret.'); }
    const dir = fs.mkdtempSync(path.join(TMP, 'mimifit-auth-'));
    tmpDirs.push(dir);
    authFile = path.join(dir, '.clasprc.json');
    fs.writeFileSync(authFile, process.env.CLASPRC_JSON, { mode: 0o600 });
  }

  console.log('▶ Building');
  const build = spawnSync(process.execPath, [path.join(ROOT, 'build.js')], { cwd: ROOT, encoding: 'utf8' });
  if (build.status !== 0) fail('Build failed:\n' + build.stdout + build.stderr);
  for (const f of FILES) if (!fs.existsSync(path.join(DIST, f))) fail(`Build did not produce dist/apps-script/${f}`);

  // Which deployment is live.
  const head = makeProjectDir('head');
  const deployments = clasp(head, ['list-deployments'], { json: true });
  const versioned = deployments.filter(d => d.versionNumber);
  let live;
  if (deploymentId) {
    live = deployments.find(d => d.deploymentId === deploymentId);
    if (!live) fail(`Deployment ${deploymentId} was not found in the script. Existing:\n` + deployments.map(d => `  ${d.deploymentId} @${d.versionNumber || 'HEAD'} ${d.description || ''}`).join('\n'));
  } else if (versioned.length === 1) {
    live = versioned[0];
    deploymentId = live.deploymentId;
  } else if (versioned.length > 1 && MODE === 'deploy') {
    fail('Several versioned deployments exist; set DEPLOYMENT_ID (GitHub variable) or "deploymentId" in deploy.config.json to the live one:\n' +
      versioned.map(d => `  ${d.deploymentId} @${d.versionNumber} ${d.description || ''}`).join('\n'));
  }
  if (live) console.log(`▶ Live deployment ${deploymentId} is on version ${live.versionNumber}`);

  // What is in the editor now (HEAD).
  console.log('▶ Reading the current Apps Script project');
  clasp(head, ['pull']);
  const remoteFiles = listFiles(head);
  if (!remoteFiles.includes('appsscript.json')) fail('The pulled project has no appsscript.json manifest.');
  const missing = FILES.filter(f => !remoteFiles.includes(f));
  if (missing.length) console.log(`  (new files to create: ${missing.join(', ')})`);
  // An empty new project has Code.gs with a sample function, which our Code.gs replaces.
  const extras = remoteFiles.filter(f => !FILES.includes(f));
  // A second copy of the app's server code (for example a "קוד.gs" left from pasting Code.gs by hand)
  // would define every function twice. Drop extra script files that hold their own doGet.
  const stale = extras.filter(f => /\.(gs|js)$/.test(f) && /function\s+doGet\s*\(/.test(fs.readFileSync(path.join(head, f), 'utf8')));
  for (const f of stale) { fs.rmSync(path.join(head, f)); console.log(`  (removing old copy of the server code: ${f})`); }
  const changed = FILES.filter(f => !sameAsDist(head, f)).concat(stale);
  const kept = extras.filter(f => !stale.includes(f));
  if (kept.length) console.log(`  (kept as they are: ${kept.join(', ')})`);

  // What the live version runs.
  let liveUpToDate = false;
  if (live) {
    const liveDir = makeProjectDir('live');
    clasp(liveDir, ['pull', '--versionNumber', String(live.versionNumber)]);
    liveUpToDate = FILES.every(f => sameAsDist(liveDir, f));
  }

  console.log(`  editor (/dev): ${changed.length ? 'differs in ' + changed.join(', ') : 'same as this build'}`);
  if (live) console.log(`  live (v${live.versionNumber}): ${liveUpToDate ? 'same as this build' : 'older than this build'}`);

  if (MODE === 'check') { console.log('\n✔ Check only, nothing was changed.'); return; }

  if (changed.length) {
    for (const f of FILES) fs.copyFileSync(path.join(DIST, f), path.join(head, f));
    console.log('▶ Pushing ' + changed.join(', '));
    // -f: avoids the interactive prompt about replacing the manifest; ours sets the web-app access settings.
    const pushed = clasp(head, ['push', '-f'], { json: true });
    console.log('  pushed: ' + (pushed.length ? pushed.join(', ') : 'nothing'));
  } else {
    console.log('▶ Editor already has this build, nothing to push');
  }

  if (MODE === 'push') {
    const dev = deployments.find(d => !d.versionNumber);
    console.log('\n✔ Pushed to the editor. Test it on the /dev URL; live users still see the old version.');
    if (dev) console.log(`  /dev URL: https://script.google.com/macros/s/${dev.deploymentId}/dev`);
    return;
  }

  if (liveUpToDate && !FORCE) {
    console.log(`\n✔ Live (v${live.versionNumber}) already runs this build. No new version created.`);
    return;
  }
  const desc = gitDescription();
  if (!live) {
    console.log(`▶ First deploy: creating the live deployment ("${desc}")`);
    const created = clasp(head, ['create-deployment', '-d', desc], { json: true });
    const id = created.deploymentId || (created.deployment || {}).deploymentId || '';
    console.log(`\n✔ Live deployment created${created.versionNumber ? ' on version ' + created.versionNumber : ''}.`);
    console.log(id ? `  URL: https://script.google.com/macros/s/${id}/exec\n  Put this id in deploy.config.json "deploymentId" and the URL in "execUrl" (the launcher page uses it).`
                   : '  ' + JSON.stringify(created));
    return;
  }
  console.log(`▶ Creating a new version and pointing the live deployment at it ("${desc}")`);
  const res = clasp(head, ['update-deployment', deploymentId, '-d', desc], { json: true });
  console.log(`\n✔ Live is now version ${res.versionNumber}: https://script.google.com/macros/s/${deploymentId}/exec`);
}

try { main(); }
catch (e) { if (!e.handled) { console.error(e); process.exitCode = 1; } }
finally { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); }
