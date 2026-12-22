// Check runner shared by baseline.mjs and verify.mjs.
// Commands are derived from the workspace and can be overridden in .migration/gate.config.json.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import {
  run, tail, readJson, readJsonLoose, exists, walk, rel, installCommand, execPrefix, runScriptCommand, git,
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

  if (want('typecheck')) {
    if (custom('typecheck')) out.push({ check: 'typecheck', project: '*', cmd: custom('typecheck') });
    else {
      const seen = new Set();
      for (const p of projects) {
        const pc = angularJsonProjectConfig(root, profile, p.name);
        const targets = pc.targets || pc.architect || {};
        for (const tn of ['build', 'test']) {
          const ts = targets[tn]?.options?.tsConfig;
          if (ts && !seen.has(ts) && exists(path.join(root, ts))) { seen.add(ts); out.push({ check: 'typecheck', project: `${p.name}:${tn}`, cmd: [...execPrefix(pm), 'tsc', '-p', ts, '--noEmit'] }); }
        }
      }
      if (!seen.size && exists(path.join(root, 'tsconfig.json'))) out.push({ check: 'typecheck', project: '*', cmd: [...execPrefix(pm), 'tsc', '-p', 'tsconfig.json', '--noEmit'] });
    }
  }

  const perProject = (check, targetNames, extra = () => []) => {
    if (!want(check)) return;
    if (custom(check)) { out.push({ check, project: '*', cmd: custom(check) }); return; }
    let any = false;
    for (const p of projects) {
      if (custom(`${check}:${p.name}`)) { out.push({ check, project: p.name, cmd: custom(`${check}:${p.name}`) }); any = true; continue; }
      for (const tn of targetNames.filter((t) => p.targets[t])) {
        if (tn === 'server' && !/server$/.test(p.targets[tn])) continue; // not an Angular server bundle
        any = true;
        const pc = angularJsonProjectConfig(root, profile, p.name);
        const production = check === 'build' && (pc.targets || pc.architect)?.[tn]?.configurations?.production;
        // `ng run` takes the configuration only as project:target:configuration; Nx accepts that form too.
        out.push({ check, project: tn === check ? p.name : `${p.name}:${tn}`, builder: p.targets[tn], cmd: [...cli, 'run', `${p.name}:${tn}${production ? ':production' : ''}`, ...extra(p, tn)] });
      }
    }
    if (!any && scripts[check]) out.push({ check, project: '*', cmd: runScriptCommand(pm, check) });
    if (!any && !scripts[check] && profile.workspace.type === 'angular-cli-1.x') {
      const legacy = { build: ['build', '--prod'], test: ['test', '--watch=false', '--single-run'], lint: ['lint'], e2e: ['e2e'] }[check];
      if (legacy) out.push({ check, project: '*', cmd: [...cli, ...legacy] });
    }
  };

  perProject('build', ['build', 'server']);
  perProject('test', ['test'], (p, tn) => {
    const b = p.targets[tn] || '';
    if (/karma/.test(b)) return ['--watch=false', '--browsers=ChromeHeadless'];
    if (/jest|vitest|unit-test/.test(b)) return isNx ? [] : ['--watch=false'];
    return [];
  });
  perProject('lint', ['lint']);
  perProject('e2e', ['e2e']);
  return out;
}

// ---------------------------------------------------------------- parsing

export function parseTestCounts(text) {
  const t = String(text);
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

export async function ssrSmoke(root, profile, cfg) {
  const conf = cfg.ssr || {};
  const entry = conf.start ? null : findServerEntry(root, conf.project);
  if (!conf.start && !entry) return { status: 'skip', summary: 'no server bundle found in dist/ (configure ssr.start in gate.config.json if SSR exists)' };
  const port = conf.port || await freePort();
  const cmd = conf.start || [process.execPath, entry];
  const env = { ...process.env, PORT: String(port), NODE_ENV: 'production' };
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

export async function runChecks(root, profile, cfg, { label, logDir, onlyChecks = null }) {
  fs.mkdirSync(logDir, { recursive: true });
  const planned = planChecks(root, profile, cfg).filter((c) => !onlyChecks || onlyChecks.includes(c.check));
  const results = [];
  for (const c of planned) {
    process.stderr.write(`→ ${c.check} ${c.project}: ${c.cmd.join(' ')}\n`);
    const r = run(c.cmd[0], c.cmd.slice(1), { cwd: root, timeoutMs: cfg.timeoutMinutes * 60000 });
    const logFile = path.join(logDir, `${label}-${c.check}-${String(c.project).replace(/[^\w.-]+/g, '_')}.log`);
    fs.writeFileSync(logFile, `$ ${r.command}\nexit ${r.code} in ${r.durationMs} ms\n\n${r.stdout}\n${r.stderr}`);
    const res = {
      check: c.check, project: c.project, builder: c.builder || null, command: r.command,
      status: r.code === 0 ? 'pass' : r.timedOut ? 'timeout' : 'fail', exitCode: r.code, durationMs: r.durationMs,
      log: rel(root, logFile), logTail: r.code === 0 ? undefined : tail(r.stdout + '\n' + r.stderr, 40),
    };
    if (c.check === 'test') res.counts = parseTestCounts(r.stdout + '\n' + r.stderr);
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
  let file = null;
  for (const line of r.stdout.split(/\r?\n/)) {
    if (line.startsWith('+++ ')) { file = line.slice(6); continue; }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const text = line.slice(1);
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
