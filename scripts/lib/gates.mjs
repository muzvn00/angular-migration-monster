// Check runner shared by baseline.mjs and verify.mjs.
// Commands are derived from the workspace and can be overridden in .migration/gate.config.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import {
  readText, satisfies, declaredDeps, run, tail, parseVersion, minVersionOf, readJson, readJsonLoose, exists, walk, rel, installCommand, execPrefix, runScriptCommand, git,
} from './common.mjs';

export const DEFAULT_CONFIG = {
  install: true, // frozen-lockfile install before checks (npm ci, pnpm/yarn --frozen-lockfile)
  checks: ['install', 'typecheck', 'build', 'test', 'lint', 'e2e', 'ssr'],
  skip: [], // names from `checks` to skip, each needs a reason in skipReasons
  skipReasons: {},
  commands: {}, // { build: ["npm","run","build:prod"], test: [...], "test:<project>": [...] }
  projects: null, // limit to these project names
  timeoutMinutes: 30,
  bundleGrowthFailPercent: 20, // gate fails when total JS+CSS grows more than this vs baseline
  ssr: null, // { project, start: ["node","dist/app/server/server.mjs"], port: 4999, path: "/", host: "localhost", readyTimeoutSeconds: 60 }
  fleet: [], // micro-frontends: [{ name, path }] other repos that must share Angular versions
  acceptedPeers: [], // packages the user keeps outside their declared range: [{ name: "ng-lib", approvedBy: "user", reason: "..." }]
  acceptedFailures: [], // failures that existed before and cannot be compared: [{ check: "lint", project: "app", approvedBy: "user", reason: "..." }]
  allowedDiffPatterns: [], // approved exceptions: [{ kind: "explicit-any", pattern: "as any", file: "src/legacy/x.ts", approvedBy: "user", reason: "..." }]; kind is one of the DIFF_PATTERNS ids or deleted-test-file
};

export function loadGateConfig(root) {
  const user = readJson(path.join(root, '.migration', 'gate.config.json'), {});
  return { ...DEFAULT_CONFIG, ...user, commands: { ...DEFAULT_CONFIG.commands, ...(user.commands || {}) } };
}

function workspaceProjects(root, profile, cfg) {
  let projects = profile.workspace.projects || [];
  if (cfg.projects) projects = projects.filter((p) => cfg.projects.includes(p.name));
  // Migrations rename builders and targets, so read them now instead of trusting the profile.
  return projects.map((p) => {
    const pc = angularJsonProjectConfig(root, profile, p.name);
    const live = pc.targets || pc.architect;
    return live ? { ...p, targets: Object.fromEntries(Object.entries(live).map(([k, v]) => [k, v?.builder || v?.executor || null])) } : p;
  });
}

function angularJsonProjectConfig(root, profile, name) {
  const file = profile.workspace.configFile ? path.join(root, profile.workspace.configFile) : null;
  const aj = file ? readJsonLoose(file, {}) : {};
  let cfg = aj.projects?.[name];
  if (typeof cfg === 'string') cfg = readJsonLoose(path.join(root, cfg, 'project.json'), {});
  if (!cfg) {
    const p = profile.workspace.projects.find((x) => x.name === name);
    if (p) cfg = readJsonLoose(path.join(root, p.root, 'project.json'), {});
  }
  return cfg || {};
}

function cliFor(profile) {
  const pm = profile.packageManager.name;
  const pre = execPrefix(pm);
  return profile.workspace.type === 'nx' ? [...pre, 'nx'] : [...pre, 'ng'];
}

const PEERS = /^(@angular\/|@angular-devkit\/|@ngrx\/|typescript$|zone\.js$|rxjs$)/;
/**
 * Declared packages whose installed version does not accept the installed Angular, TypeScript, RxJS or zone.js.
 * Yarn, pnpm and `--force` install these without stopping, and the app may still build.
 * Returns null when node_modules cannot be read (Yarn PnP). With `all`, any peer counts, as for npm 7+.
 */
export function peerMismatches(root, { all = false } = {}) {
  const read = (n) => readJson(path.join(root, 'node_modules', ...n.split('/'), 'package.json'), null);
  if (!read('@angular/core')) return null;
  const out = [];
  for (const name of Object.keys(declaredDeps(root))) {
    const p = read(name);
    for (const [peer, range] of Object.entries(p?.peerDependencies || {})) {
      const found = (all || PEERS.test(peer)) && read(peer)?.version;
      if (found && !/^(workspace|catalog|npm|file|link):|\//.test(range) && !satisfies(found, range)) out.push({ name, version: p.version, peer, range, installed: found });
    }
  }
  return out;
}

/** Heap for the second try after "out of memory": 60 % of what this machine or container has, 8 GB at most. */
export function retryHeapMb(total = os.totalmem(), limit = process.constrainedMemory?.() || Number(readText('/sys/fs/cgroup/memory.max', '')) || 0) {
  return Math.min(8192, Math.floor(Math.min(total, limit || Infinity) / 1048576 * 0.6));
}

/** Builds the list of commands to run. Each entry: { check, project, cmd: [..] } */
export function planChecks(root, profile, cfg) {
  const out = [];
  const pm = profile.packageManager.name;
  const cli = cliFor(profile);
  const isNx = profile.workspace.type === 'nx';
  const scripts = profile.repo.scripts || {};
  const projects = workspaceProjects(root, profile, cfg);
  const want = (c) => cfg.checks.includes(c) && !cfg.skip.includes(c);
  const custom = (key) => cfg.commands[key];

  if (want('install') && cfg.install) out.push({ check: 'install', project: '*', cmd: custom('install') || installCommand(pm, { frozen: !!profile.packageManager.lockfile, berry: exists(path.join(root, '.yarnrc.yml')) }) });

  const checkTypes = () => {
    if (!want('typecheck')) return;
    if (custom('typecheck')) out.push({ check: 'typecheck', project: '*', cmd: custom('typecheck') });
    else {
      const seen = new Set();
      for (const p of projects) {
        const pc = angularJsonProjectConfig(root, profile, p.name);
        const targets = pc.targets || pc.architect || {};
        for (const tn of ['build', 'test']) {
          // Jest and Vitest targets often name no tsconfig; the generated one sits next to the project.
          const spec = [p.root, 'tsconfig.spec.json'].filter(Boolean).join('/');
          const ts = targets[tn]?.options?.tsConfig || (tn === 'test' && targets.test && exists(path.join(root, spec)) ? spec : null);
          if (ts && !seen.has(ts) && exists(path.join(root, ts))) { seen.add(ts); out.push({ check: 'typecheck', project: `${p.name}:${tn}`, cmd: [...execPrefix(pm), 'tsc', '-p', ts, '--noEmit'] }); }
        }
      }
      if (!seen.size && exists(path.join(root, 'tsconfig.json'))) out.push({ check: 'typecheck', project: '*', cmd: [...execPrefix(pm), 'tsc', '-p', 'tsconfig.json', '--noEmit'] });
    }
  };
  // Angular 9 to 15: the build runs ngcc, which rewrites the types of libraries in node_modules.
  // Checked before the build, the result depends on whether an earlier build ran.
  const coreMajor = parseVersion(minVersionOf(readJson(path.join(root, 'package.json'), {})?.dependencies?.['@angular/core']) || '')?.major;
  const ngcc = coreMajor >= 9 && coreMajor <= 15;
  if (!ngcc) checkTypes();

  // From v23 on, Nx in CI hides the output of tasks that passed, and with it the test counts.
  const pkg = readJson(path.join(root, 'package.json'), {});
  const nxVersion = readJson(path.join(root, 'node_modules', 'nx', 'package.json'), {})?.version || minVersionOf(pkg.devDependencies?.nx || pkg.dependencies?.nx || '');
  const fullOutput = isNx && parseVersion(nxVersion || '')?.major >= 23 ? ['--output-style=static'] : [];
  const perProject = (check, targetNames, extra = () => []) => {
    if (!want(check)) return;
    if (custom(check)) { out.push({ check, project: '*', cmd: custom(check) }); return; }
    let any = false;
    // Starting Nx once per project takes longer than most library tests, so large workspaces run them together.
    const having = targetNames.length === 1 ? projects.filter((p) => p.targets[targetNames[0]]) : [];
    const options = new Set(having.map((p) => extra(p, targetNames[0]).join(' ')));
    if (isNx && having.length > 10 && options.size === 1 && !having.some((p) => custom(`${check}:${p.name}`))) {
      const which = cfg.projects ? [`--projects=${having.map((p) => p.name).join(',')}`] : ['--all'];
      out.push({ check, project: '*', cmd: [...cli, 'run-many', `--target=${targetNames[0]}`, ...which, '--skip-nx-cache', ...fullOutput, ...extra(having[0], targetNames[0])] });
      return;
    }
    for (const p of projects) {
      if (custom(`${check}:${p.name}`)) { out.push({ check, project: p.name, cmd: custom(`${check}:${p.name}`) }); any = true; continue; }
      for (const tn of targetNames.filter((t) => p.targets[t])) {
        if (tn === 'server' && !/server$/.test(p.targets[tn])) continue; // not an Angular server bundle
        any = true;
        const pc = angularJsonProjectConfig(root, profile, p.name);
        const configurations = (pc.targets || pc.architect)?.[tn]?.configurations || {};
        const config = check === 'build' && configurations.production ? 'production' : check === 'test' && configuration && configurations[configuration] ? configuration : null;
        // `ng run` takes the configuration only as project:target:configuration; Nx accepts that form too.
        out.push({ check, project: tn === check ? p.name : `${p.name}:${tn}`, builder: p.targets[tn], cmd: [...cli, 'run', `${p.name}:${tn}${config ? `:${config}` : ''}`, ...(isNx ? ['--skip-nx-cache'] : []), ...extra(p, tn)] });
      }
    }
    if (!any && scripts[check]) out.push({ check, project: '*', cmd: runScriptCommand(pm, check) });
    if (!any && !scripts[check] && profile.workspace.type === 'angular-cli-1.x') {
      const legacy = { build: ['build', '--prod'], test: ['test', '--watch=false', '--single-run'], lint: ['lint'], e2e: ['e2e'] }[check];
      if (legacy) out.push({ check, project: '*', cmd: [...cli, ...legacy] });
    }
  };

  // The project's own `ng test` script knows the configuration its tests need.
  const testScript = ['test:ci', 'test:headless', 'test'].map((s) => scripts[s]).find((s) => /^(npx |yarn )?ng test\b[^&|;]*$/.test(s || ''));
  const testFlags = (testScript || '').replace(/^.*?ng test\b/, '').split(/\s+/)
    .filter((a) => /^--/.test(a) && /=/.test(a) && !/^--(watch|browsers|code-?coverage|codeCoverage|project|progress|reporters)\b/.test(a));
  const configuration = (testScript || '').match(/(?:--configuration|-c)[= ](\S+)/)?.[1];

  perProject('build', ['build', 'server']);
  if (ngcc) checkTypes();
  perProject('test', ['test'], (p, tn) => {
    const b = p.targets[tn] || '';
    if (/karma/.test(b)) return [...testFlags.filter((a) => !/^--configuration/.test(a)), '--watch=false', '--browsers=ChromeHeadless'];
    if (/jest|vitest|unit-test/.test(b)) return isNx ? [] : ['--watch=false'];
    return [];
  });
  perProject('lint', ['lint']);
  perProject('e2e', ['e2e']);
  return out;
}

// ---------------------------------------------------------------- parsing

export function parseTestCounts(text) {
  // eslint-disable-next-line no-control-regex
  const t = String(text).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, ''); // colors split "148 of 148" from "(1 FAILED)"
  // One command can run several Jest or Vitest projects, each with its own summary line.
  const fromSummaries = (runner, re) => {
    const all = [...t.matchAll(re)];
    if (!all.length) return null;
    const g = (k) => all.reduce((n, m) => n + +((m[1].match(new RegExp(`(\\d+) ${k}`)) || [0, 0])[1]), 0);
    return { runner, total: all.reduce((n, m) => n + +m[2], 0), passed: g('passed'), failed: g('failed'), skipped: g('skipped') + g('todo') };
  };
  // Karma: "Executed 42 of 44 (1 FAILED) (skipped 2) SUCCESS"
  const karma = [...t.matchAll(/Executed (\d+) of (\d+)(?: \((\d+) FAILED\))?(?: \(skipped (\d+)\))?/g)].pop();
  if (karma) return { runner: 'karma', total: +karma[2], executed: +karma[1], failed: +(karma[3] || 0), skipped: +(karma[4] || 0), passed: +karma[1] - +(karma[3] || 0) };
  // Jest: "Tests:       1 failed, 2 skipped, 40 passed, 43 total"
  // Vitest: "Tests  2 failed | 40 passed | 1 skipped (43)"
  return fromSummaries('jest', /Tests:\s+([^\n]*?)(\d+) total/g) || fromSummaries('vitest', /Tests\s+([^\n(]*)\((\d+)\)/g);
}

/**
 * What a failed check complains about, to compare a check that failed before the upgrade with the same
 * check after it. { 'file code': count }, or null when nothing in the output can be compared.
 */
export function parseFailures(check, text) {
  // eslint-disable-next-line no-control-regex
  const t = String(text).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\\/g, '/');
  const out = {};
  const add = (k) => { out[k] = (out[k] || 0) + 1; };
  const clean = (f) => f.trim().replace(/^.*?(?=(node_modules|src|apps|libs|projects|packages)\/)/, '').replace(/^\.\//, '');
  if (check === 'lint') {
    // ESLint "stylish": a line with the file, then "  12:5  error  Message  rule-name".
    let file = '';
    for (const line of t.split(/\r?\n/)) {
      if (/^\S.*\.(ts|js|mjs|cjs|tsx|html)$/.test(line.trim()) && !/\s{2}/.test(line.trim())) file = clean(line);
      const m = line.match(/^\s*\d+:\d+\s+error\s+.*?(\S+)\s*$/); if (m) add(`${file} ${m[1]}`);
      // A linter that stops before it reads a file, for example on a plugin that is not installed.
      const crash = line.match(/^\s*(Oops! Something went wrong|(?:[A-Z]\w*)?Error: .+)/); if (crash) add(`stopped: ${crash[1].replace(/\d+/g, 'N').slice(0, 160)}`);
      const ts = line.match(/^ERROR: (.+?):\d+:\d+ - /); if (ts) add(`${clean(ts[1])} tslint`);
    }
  } else if (check === 'test') {
    for (const line of t.split(/\r?\n/)) {
      const m = line.match(/^\s*●\s+(.+›.+)$/) || line.match(/^.*?\(.*?\)\s+(.+) FAILED$/) || line.match(/^\s*FAIL\s+(.+ > .+)$/);
      if (m) out[m[1].trim()] = 1;
      // Also the file: a suite that cannot start lists no test.
      const suite = !line.includes(' > ') && line.match(/^\s*FAIL\s+(?:.*\s)?(\S+\.(?:spec|test)\.[cm]?[jt]sx?)\b/); if (suite) out[`suite ${clean(suite[1])}`] = 1;
    }
  }
  // tsc: "a.ts(1,2): error TS1:" or "a.ts:1:2 - error TS1:". Angular CLI: "Error: a.ts:1:2 - error NG1:" or "[ERROR] NG1: ..." then the file.
  for (const m of t.matchAll(/^(?:Error: )?\s*([^\s()][^\n()]*?\.[cm]?(?:tsx?|html))(?:\(\d+,\d+\)|:\d+:\d+)(?: -|:) error ((?:TS|NG)-?\d+)/gm)) add(`${clean(m[1])} ${m[2]}`);
  for (const m of t.matchAll(/\[ERROR\] ((?:TS|NG)-?\d+)[^\n]*\n(?:\s*\n)?\s*([^\s:][^\n:]*):\d+:\d+/g)) add(`${clean(m[2])} ${m[1]}`);
  // Nx names every project that failed, also the ones whose output has none of the formats above.
  for (const block of t.matchAll(/^\s*Failed tasks:\s*\n((?:\s*- \S+:\S+[^\n]*\n?|\s*\n)+)/gm)) for (const m of block[1].matchAll(/- (\S+:\S+)/g)) out[`task ${m[1]}`] = 1;
  // Unknown format: compare the lines that report the failure, without the numbers that change on every run.
  if (!Object.keys(out).length) {
    // A warning and its details are not the failure: indented lines, and the code frame ("12   {{ user.errors }}").
    let warning = false;
    for (const line of t.split(/\r?\n/)) {
      if (/^\s*(\W+\s*)?\[?warn(ing)?\b/i.test(line)) { warning = true; continue; }
      if (warning && !line.trim()) continue;
      if (warning && /^(\s+\S|\d+\s{2,})/.test(line) && !/^\s*(✖|✘|×|\[?error\b(?! occurs in the template))/i.test(line)) continue;
      warning = false;
      if (/error|fail|cannot|can't|not found|unable to|exception/i.test(line)) add(`log: ${line.trim().replace(/\d+/g, 'N').slice(0, 160)}`);
    }
  }
  return Object.keys(out).length ? out : null;
}

/** Failures in `now` that `before` does not have, or has fewer times. */
export function newFailures(before, now) {
  return Object.entries(now || {}).filter(([k, n]) => n > (before?.[k] || 0)).map(([k, n]) => (n - (before?.[k] || 0) > 1 ? `${k} (${n - (before?.[k] || 0)} times)` : k));
}

function sumCounts(list) {
  const out = { total: 0, passed: 0, failed: 0, skipped: 0, parsed: 0 };
  for (const c of list) if (c) { out.total += c.total; out.passed += c.passed; out.failed += c.failed; out.skipped += c.skipped; out.parsed++; }
  return out;
}

export function bundleSizes(root) {
  const dist = path.join(root, 'dist');
  if (!exists(dist)) return null;
  const files = walk(dist, ['.js', '.mjs', '.css'], { ignore: new Set(['server', 'node_modules']) });
  const perDir = {};
  let total = 0;
  for (const f of files) {
    const size = fs.statSync(f).size;
    total += size;
    const top = rel(dist, f).split('/').slice(0, 2).join('/');
    perDir[top] = (perDir[top] || 0) + size;
  }
  return { totalBytes: total, files: files.length, perDir };
}

// ---------------------------------------------------------------- SSR smoke test

function findServerEntry(root, project) {
  const dist = path.join(root, 'dist');
  if (!exists(dist)) return null;
  const cands = walk(dist, ['.mjs', '.js'], { ignore: new Set(['node_modules', 'browser']) })
    .filter((f) => /[\\/]server[\\/](server\.mjs|main\.js)$/.test(f));
  if (project) { const pick = cands.find((f) => f.includes(`${path.sep}${project}${path.sep}`)); if (pick) return pick; }
  return cands[0] || null;
}

function freePort() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

function httpGet(url, host, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(url, { headers: { host, accept: 'text/html' }, timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; if (body.length > 5_000_000) req.destroy(); });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: '', error: 'timeout' }); });
    req.on('error', (e) => resolve({ status: 0, body: '', error: e.message }));
  });
}

/** Angular stamps ng-version on the root it renders (v4 to v22); a static index.html, even with a loading placeholder, has none. */
export function analyseSsrHtml(html) {
  const serverContext = /ng-server-context=/.test(html);
  const hydrationMarkers = /ngh=|nghm|<script id="ng-state"/.test(html);
  return { serverContext, hydrationMarkers, rendered: serverContext || /<[^>]+\sng-version=/.test(html) };
}

/**
 * Renders the first page. Angular rejects hosts that are not listed, localhost included, and that would hide
 * whether the app renders. So when no production host is configured, a rejected localhost is allowed for a
 * second try, and `hostRejected` tells the gate about it.
 */
export async function ssrSmoke(root, profile, cfg) {
  const first = await renderOnce(root, cfg, {});
  if (first.status !== 'fail' || cfg.ssr?.host || process.env.NG_ALLOWED_HOSTS || !/is not allowed/.test(first.logTail || '')) return first;
  const second = await renderOnce(root, cfg, { NG_ALLOWED_HOSTS: 'localhost,127.0.0.1' });
  if (second.status !== 'pass') return first;
  return { ...second, hostRejected: true, summary: `${second.summary}, after allowing localhost for this test. Production hosts are not tested: set ssr.host in gate.config.json` };
}

async function renderOnce(root, cfg, extraEnv) {
  const conf = cfg.ssr || {};
  const entry = conf.start ? null : findServerEntry(root, conf.project);
  if (!conf.start && !entry) return { status: 'skip', summary: 'no server bundle found in dist/ (configure ssr.start in gate.config.json if SSR exists)' };
  const port = conf.port || await freePort();
  const cmd = conf.start || [process.execPath, entry];
  const env = { ...process.env, PORT: String(port), NODE_ENV: 'production', ...extraEnv };
  const child = spawn(cmd[0], cmd.slice(1), { cwd: root, env, shell: process.platform === 'win32' && !!conf.start, windowsHide: true });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const host = conf.host || `localhost:${port}`;
  const url = `http://127.0.0.1:${port}${conf.path || '/'}`;
  const deadline = Date.now() + (conf.readyTimeoutSeconds || 60) * 1000;
  let res = { status: 0 };
  while (Date.now() < deadline) {
    res = await httpGet(url, host, 15000);
    if (res.status) break;
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  try { child.kill(); } catch { /* already gone */ }
  if (process.platform === 'win32' && child.pid) run('taskkill', ['/pid', String(child.pid), '/T', '/F'], { timeoutMs: 15000 });
  const a = analyseSsrHtml(res.body || '');
  const ok = res.status === 200 && a.rendered;
  return {
    status: ok ? 'pass' : 'fail',
    summary: ok ? `HTTP 200 with server-rendered markup${a.serverContext ? ' (ng-server-context)' : ''}`
      : res.status === 200 ? 'HTTP 200 but no Angular-rendered markup: client-side rendering fallback (check allowedHosts / trustProxyHeaders, see references/ecosystem/ssr.md)'
        : res.status === 400 ? 'HTTP 400: host validation rejected the request (configure allowedHosts)'
          : `server did not answer correctly (status ${res.status}${res.error ? `, ${res.error}` : ''})`,
    command: cmd.join(' '), url, host, httpStatus: res.status, analysis: a, logTail: tail(log, 30),
  };
}

// ---------------------------------------------------------------- run all

const NETWORK_ERROR = /\b(EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ECONNREFUSED)\b|socket hang up|network (connection|timeout)/i;

export async function runChecks(root, profile, cfg, { label, logDir, onlyChecks = null }) {
  fs.mkdirSync(logDir, { recursive: true });
  const planned = planChecks(root, profile, cfg).filter((c) => !onlyChecks || onlyChecks.includes(c.check));
  const results = [];
  const before = readJson(path.join(root, '.migration', 'baseline.json'), {}).results || [];
  const withHeap = (mb) => ({ NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --max-old-space-size=${mb}`.trim() });
  const ownHeap = /max[-_]old[-_]space/.test(process.env.NODE_OPTIONS || '');
  for (const c of planned) {
    process.stderr.write(`→ ${c.check} ${c.project}: ${c.cmd.join(' ')}\n`);
    // A check that ran out of memory in the baseline starts with the memory that was enough there.
    let heapMb = ownHeap ? undefined : before.find((b) => b.check === c.check && b.project === c.project)?.heapMb;
    // Yarn 1 answers "Already up-to-date" from this marker without checking engines, which a clean CI install does.
    if (c.check === 'install') fs.rmSync(path.join(root, 'node_modules', '.yarn-integrity'), { force: true });
    let r = run(c.cmd[0], c.cmd.slice(1), { cwd: root, timeoutMs: cfg.timeoutMinutes * 60000, env: heapMb ? withHeap(heapMb) : {} });
    if (c.check === 'install' && r.code !== 0 && NETWORK_ERROR.test(r.stdout + r.stderr)) {
      process.stderr.write('  network error, trying once more\n');
      r = run(c.cmd[0], c.cmd.slice(1), { cwd: root, timeoutMs: cfg.timeoutMinutes * 60000 });
    }
    if (r.code !== 0 && /heap out of memory|Reached heap limit/i.test(r.stdout + r.stderr) && !ownHeap && !heapMb) {
      const mb = retryHeapMb();
      process.stderr.write(`  out of memory, trying once more with ${mb} MB\n`);
      r = run(c.cmd[0], c.cmd.slice(1), { cwd: root, timeoutMs: cfg.timeoutMinutes * 60000, env: withHeap(mb) });
      heapMb = mb;
    }
    const logFile = path.join(logDir, `${label}-${c.check}-${String(c.project).replace(/[^\w.-]+/g, '_')}.log`);
    fs.writeFileSync(logFile, `$ ${r.command}\nexit ${r.code} in ${r.durationMs} ms\n\n${r.stdout}\n${r.stderr}`);
    const res = {
      check: c.check, project: c.project, builder: c.builder || null, command: r.command, heapMb,
      status: r.code === 0 ? 'pass' : r.timedOut ? 'timeout' : 'fail', exitCode: r.code, durationMs: r.durationMs,
      log: rel(root, logFile), logTail: r.code === 0 ? undefined : tail(r.stdout + '\n' + r.stderr, 40),
    };
    if (c.check === 'test') res.counts = parseTestCounts(r.stdout + '\n' + r.stderr);
    if (res.status !== 'pass') res.failures = parseFailures(c.check, r.stdout + '\n' + r.stderr);
    results.push(res);
    process.stderr.write(`  ${res.status} (${Math.round(r.durationMs / 1000)} s)\n`);
    if (c.check === 'install' && res.status !== 'pass') break; // nothing else is meaningful
  }
  const wantSsr = cfg.checks.includes('ssr') && !cfg.skip.includes('ssr') && (!onlyChecks || onlyChecks.includes('ssr'));
  const hasSsr = profile.ecosystem.ssr.angularSsr || profile.ecosystem.ssr.universal.length || profile.ecosystem.ssr.platformServer || cfg.ssr;
  if (wantSsr && hasSsr && results.every((r) => r.check !== 'build' || r.status === 'pass')) {
    process.stderr.write('→ ssr render smoke test\n');
    const s = await ssrSmoke(root, profile, cfg);
    results.push({ check: 'ssr', project: cfg.ssr?.project || '*', ...s });
    process.stderr.write(`  ${s.status}: ${s.summary}\n`);
  }
  const skipped = cfg.skip.map((s) => ({ check: s, status: 'skipped', reason: cfg.skipReasons[s] || 'no reason given (needs one)' }));
  return {
    results, skipped,
    testCounts: sumCounts(results.filter((r) => r.check === 'test').map((r) => r.counts)),
    bundle: bundleSizes(root),
  };
}

// ---------------------------------------------------------------- diff scan

const CODE = /\.([cm]?[jt]sx?|html)$/;
const DIFF_PATTERNS = [
  { id: 'focused-or-skipped-test', files: CODE, re: /(?<![.\w$])(xit|xdescribe|fit|fdescribe|xtest)\s*\(|\b(it|describe|test)\.(skip|only|todo)\s*\(/ },
  { id: 'explicit-any', files: /(?<!\.(spec|test))\.[cm]?tsx?$/, re: /:\s*any\b|<any>|\bas any\b/ },
  { id: 'ts-ignore', files: CODE, re: /@ts-ignore|@ts-nocheck|@ts-expect-error/ },
  { id: 'eslint-disable', files: CODE, re: /eslint-disable/ },
  { id: 'tslint-disable', files: CODE, re: /tslint:disable/ },
  { id: 'legacy-peer-deps', files: /(\.npmrc|package\.json|\.ya?ml|Dockerfile|\.sh)$/, re: /legacy-peer-deps|--force\b/ },
];

/** Scans added lines between `base` and the working tree for shortcut patterns. */
export function scanDiff(root, base, allowed = []) {
  const r = git(root, ['diff', '--unified=0', '--no-color', base, '--', '.', ':(exclude).migration', ':(exclude)package-lock.json', ':(exclude)pnpm-lock.yaml', ':(exclude)yarn.lock']);
  if (r.code !== 0) return { error: r.stderr.trim() || 'git diff failed', findings: [] };
  const findings = [];
  // A migration that only indents or moves a line shows it as removed and added: that is not a new suppression.
  const lines = r.stdout.split(/\r?\n/), removed = {};
  let file = null;
  for (const line of lines) {
    if (line.startsWith('+++ ')) file = line.slice(6);
    else if (line.startsWith('-') && !line.startsWith('--- ')) { const k = `${file}\n${line.slice(1).trim()}`; removed[k] = (removed[k] || 0) + 1; }
  }
  file = null;
  for (const line of lines) {
    if (line.startsWith('+++ ')) { file = line.slice(6); continue; }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const text = line.slice(1), same = `${file}\n${text.trim()}`;
    if (removed[same]) { removed[same]--; continue; }
    for (const p of DIFF_PATTERNS) {
      if (!p.files.test(file || '') || !p.re.test(text)) continue;
      const ok = allowed.find((a) => a.kind === p.id && (!a.file || a.file === file) && (!a.pattern || text.includes(a.pattern)));
      findings.push({ pattern: p.id, file, line: text.trim().slice(0, 200), approved: !!ok, approval: ok || undefined });
    }
  }
  const deleted = git(root, ['diff', '--name-only', '--diff-filter=D', base]).stdout.split(/\r?\n/).filter((f) => /\.(spec|test)\.[tj]s$/.test(f));
  for (const f of deleted) findings.push({ pattern: 'deleted-test-file', file: f, line: '', approved: !!allowed.find((a) => a.kind === 'deleted-test-file' && a.file === f) });
  return { base, findings };
}
