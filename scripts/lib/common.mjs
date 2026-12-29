// Shared helpers for the angular-migration-monster scripts.
// Node built-ins only. Works on Windows, macOS and Linux. Needs Node 16+.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA_DIR = path.join(SKILL_ROOT, 'data');
export const MIGRATION_DIR_NAME = '.migration';

// ---------------------------------------------------------------- arguments

/**
 * Parses `--key value`, `--key=value` and boolean `--flag` arguments.
 * `spec` lists boolean flags so they do not swallow the next argument.
 */
export function parseArgs(argv, booleanFlags = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > -1) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    if (booleanFlags.includes(key) || i + 1 >= argv.length || argv[i + 1].startsWith('--')) out[key] = true;
    else out[key] = argv[++i];
  }
  return out;
}

export function printHelpAndExit(text, code = 0) {
  process.stdout.write(text.trim() + '\n');
  process.exit(code);
}

export function fail(message, code = 1) {
  process.stderr.write(`ERROR: ${message}\n`);
  process.exit(code);
}

// ---------------------------------------------------------------- files

export function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Cannot read JSON ${file}: ${e.message}`);
  }
}

/** angular.json and tsconfig files may contain comments and trailing commas. */
export function readJsonLoose(file, fallback = undefined) {
  try {
    return JSON.parse(stripJsonComments(stripBom(fs.readFileSync(file, 'utf8'))));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Cannot read JSON ${file}: ${e.message}`);
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

export function readText(file, fallback = '') {
  try { return stripBom(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

function stripBom(s) { return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }

export function stripJsonComments(s) {
  let out = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (c === '\\') { out += s[++i] ?? ''; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

const DEFAULT_IGNORES = new Set(['node_modules', '.git', 'dist', 'tmp', 'out-tsc', '.angular', '.nx', 'coverage', '.migration', 'bower_components', '.cache', '.next', 'build']);

/** Recursively lists files under `dir` whose extension is in `exts` (for example ['.ts','.html']).
 *  Skips agent skills installed in the project (folders with a SKILL.md): this one ships sample Angular apps. */
export function walk(dir, exts, { ignore = DEFAULT_IGNORES, limit = 200000 } = {}) {
  const out = [];
  const stack = [dir];
  while (stack.length && out.length < limit) {
    const d = stack.pop();
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    if (d !== dir && entries.some((e) => e.name === 'SKILL.md')) continue;
    for (const e of entries) {
      if (ignore.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (!exts || exts.includes(path.extname(e.name).toLowerCase())) out.push(p);
    }
  }
  return out;
}

export function rel(root, p) { return path.relative(root, p).split(path.sep).join('/'); }

// ---------------------------------------------------------------- semver (subset)

/** Parses "1.2.3", "v1.2.3", "1.2.3-rc.1". Returns null when it is not a version. */
export function parseVersion(v) {
  if (v == null) return null;
  const m = String(v).trim().match(/^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  const num = (x) => (x === undefined || x === 'x' || x === '*' ? null : Number(x));
  return { major: Number(m[1]), minor: num(m[2]), patch: num(m[3]), pre: m[4] || null };
}

export function compareVersions(a, b) {
  const pa = typeof a === 'string' ? parseVersion(a) : a;
  const pb = typeof b === 'string' ? parseVersion(b) : b;
  for (const k of ['major', 'minor', 'patch']) {
    const x = pa[k] ?? 0, y = pb[k] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (pa.pre && !pb.pre) return -1;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && pb.pre) return pa.pre < pb.pre ? -1 : pa.pre > pb.pre ? 1 : 0;
  return 0;
}

function comparatorsFor(token) {
  // Returns a list of [op, versionObject] for one range token.
  const t = token.trim();
  if (t === '' || t === '*' || t === 'x' || t === 'latest') return [];
  const m = t.match(/^(\^|~>?|>=|<=|>|<|=)?\s*(.+)$/);
  const op = m[1] || '';
  const v = parseVersion(m[2]);
  if (!v) return [['invalid', null]];
  const lower = { major: v.major, minor: v.minor ?? 0, patch: v.patch ?? 0, pre: v.pre };
  if (op === '^') {
    let upper;
    if (v.major > 0 || v.minor === null) upper = { major: v.major + 1, minor: 0, patch: 0, pre: '0' };
    else if ((v.minor ?? 0) > 0 || v.patch === null) upper = { major: 0, minor: (v.minor ?? 0) + 1, patch: 0, pre: '0' };
    else upper = { major: 0, minor: 0, patch: (v.patch ?? 0) + 1, pre: '0' };
    return [['>=', lower], ['<', upper]];
  }
  if (op === '~' || op === '~>') {
    const upper = v.minor === null ? { major: v.major + 1, minor: 0, patch: 0, pre: '0' } : { major: v.major, minor: v.minor + 1, patch: 0, pre: '0' };
    return [['>=', lower], ['<', upper]];
  }
  if (op === '' || op === '=') {
    if (v.minor === null) return [['>=', lower], ['<', { major: v.major + 1, minor: 0, patch: 0, pre: '0' }]];
    if (v.patch === null) return [['>=', lower], ['<', { major: v.major, minor: v.minor + 1, patch: 0, pre: '0' }]];
    return [['=', lower]];
  }
  if (op === '<' && (v.minor === null || v.patch === null)) return [['<', { ...lower, pre: '0' }]];
  if (op === '<=' && v.minor === null) return [['<', { major: v.major + 1, minor: 0, patch: 0, pre: '0' }]];
  if (op === '<=' && v.patch === null) return [['<', { major: v.major, minor: v.minor + 1, patch: 0, pre: '0' }]];
  if (op === '>' && v.minor === null) return [['>=', { major: v.major + 1, minor: 0, patch: 0 }]];
  if (op === '>' && v.patch === null) return [['>=', { major: v.major, minor: v.minor + 1, patch: 0 }]];
  return [[op, lower]];
}

function splitAndSet(set) {
  // "1.2.3 - 2.3.4" hyphen ranges and space separated comparators.
  const hy = set.match(/^\s*(\S+)\s+-\s+(\S+)\s*$/);
  if (hy) return [`>=${hy[1]}`, `<=${hy[2]}`];
  return set.replace(/(>=|<=|>|<|=|\^|~>?)\s+/g, '$1').trim().split(/\s+/);
}

/** True when `version` satisfies `range` (npm semantics, pre-releases only match exact pre ranges). */
export function satisfies(version, range) {
  const v = typeof version === 'string' ? parseVersion(version) : version;
  if (!v || range == null) return false;
  const r = String(range).trim();
  if (/^(npm:|file:|link:|git|http|workspace:|github:)/.test(r) || r.includes('/')) return false;
  return r.split('||').some((set) => {
    const comps = splitAndSet(set).flatMap(comparatorsFor);
    if (comps.some(([op]) => op === 'invalid')) return false;
    if (v.pre && !comps.some(([, c]) => c && c.pre && c.major === v.major && c.minor === v.minor && c.patch === v.patch)) {
      if (comps.length) return false;
    }
    return comps.every(([op, c]) => {
      const cmp = compareVersions(v, c);
      switch (op) {
        case '>=': return cmp >= 0;
        case '<=': return cmp <= 0;
        case '>': return cmp > 0;
        case '<': return cmp < 0;
        case '=': return cmp === 0;
        default: return false;
      }
    });
  });
}

/** Smallest version a declared range allows, as "x.y.z" (best effort, for "^15.2.0", "~15.2", "15.2.x"). */
export function minVersionOf(range) {
  if (!range) return null;
  const first = String(range).split('||').map((s) => s.trim())
    .map((s) => s.replace(/^[\^~=v>]+=?\s*/, '').split(/\s+/)[0])
    .map(parseVersion).filter(Boolean)
    .sort(compareVersions)[0];
  if (!first) return null;
  return `${first.major}.${first.minor ?? 0}.${first.patch ?? 0}`;
}

export function majorOf(rangeOrVersion) {
  const v = minVersionOf(rangeOrVersion);
  return v ? Number(v.split('.')[0]) : null;
}

/** Highest version in `versions` that satisfies `range`, ignoring pre-releases. */
export function maxSatisfying(versions, range) {
  return versions.filter((x) => !parseVersion(x)?.pre && satisfies(x, range)).sort(compareVersions).pop() || null;
}

// ---------------------------------------------------------------- project

/** Reads `catalog:` and `catalogs:` from pnpm-workspace.yaml or .yarnrc.yml: { default: {pkg: range}, name: {...} }. */
export function readCatalogs(root) {
  const out = {};
  for (let d = path.resolve(root); ; d = path.dirname(d)) {
    for (const f of ['pnpm-workspace.yaml', '.yarnrc.yml']) {
      let section = null, name = null;
      for (const raw of readText(path.join(d, f)).split(/\r?\n/)) {
        const line = raw.replace(/\s+#.*$/, '');
        const m = line.match(/^(\s*)(?:"([^"]+)"|'([^']+)'|([^\s:'"#][^:]*)):\s*(.*)$/);
        if (!m) continue;
        const key = m[2] || m[3] || m[4].trim(), value = m[5].trim().replace(/^(["'])(.*)\1$/, '$2');
        if (!m[1]) { section = key; name = null; continue; }
        if (section === 'catalog' && value) (out.default ||= {})[key] ||= value;
        if (section === 'catalogs') { if (value) { if (name) (out[name] ||= {})[key] ||= value; } else name = key; }
      }
    }
    if (exists(path.join(d, 'pnpm-workspace.yaml')) || exists(path.join(d, '.git')) || path.dirname(d) === d) return out;
  }
}

/** Dependencies of the project's package.json, with `catalog:` entries replaced by their range. */
export function declaredDeps(root, fields = ['dependencies', 'devDependencies']) {
  const pkg = readJson(path.join(root, 'package.json'), {});
  const deps = Object.assign({}, ...fields.map((f) => pkg[f] || {}));
  if (!Object.values(deps).some((r) => String(r).startsWith('catalog:'))) return deps;
  const catalogs = readCatalogs(root);
  for (const [n, r] of Object.entries(deps)) if (String(r).startsWith('catalog:')) deps[n] = catalogs[r.slice(8).trim() || 'default']?.[n] || r;
  return deps;
}

/** False for git, URL, file and workspace dependencies: the npm registry says nothing about them. */
export const fromRegistry = (spec) => !/^(git[+:@]|github:|gitlab:|bitbucket:|https?:|file:|link:|portal:|patch:|workspace:|\.{0,2}\/|[\w.-]+\/[\w.-]+(#|$))/.test(String(spec || ''));

/**
 * True when `ng update` of this CLI downloads the CLI of the target major. Older ones download the newest
 * CLI there is, which refuses the Node.js version of the hop. Checked in the source of every release.
 */
export function cliFindsRunner(version) {
  const v = parseVersion(version); if (!v) return false;
  const first = { 10: '10.2.4', 11: '11.2.16', 12: '12.2.14', 13: '13.0.4' }[v.major];
  return v.major > 13 || (!!first && compareVersions(version, first) >= 0);
}

/**
 * True when the installed package has Angular classes compiled for View Engine only. Such packages carry
 * *.metadata.json files, which Ivy builds do not write. ngcc converts them on Angular 9 to 15; from 16 on nothing
 * does. Old packages with plain functions or classes only (no decorator in the metadata) keep working.
 */
export function isViewEngineOnly(root, name) {
  const dir = path.join(root, 'node_modules', ...name.split('/'));
  let files = [];
  try { files = fs.readdirSync(dir); } catch { return false; }
  return files.some((f) => f.endsWith('.metadata.json') && /"module":"@angular\/core","name":"(NgModule|Component|Directive|Pipe|Injectable)"/.test(readText(path.join(dir, f), '')));
}

/** Packages changed by patch-package, pnpm or Yarn patches: [{ name, version, file }]. A patch fits one version. */
export function patchedPackages(root) {
  const out = [];
  const dir = path.join(root, 'patches');
  for (const f of exists(dir) ? fs.readdirSync(dir) : []) {
    // "@angular+core+15.2.10.patch", nested "a++b+1.0.0.patch", sequenced "a+1.0.0+001+text.patch"
    const m = f.replace(/\.dev\.patch$|\.patch$/, '').split('++').pop().match(/^(@[^+]+\+[^+]+|[^@+][^+]*)\+(\d[^+]*)/);
    if (/\.patch$/.test(f) && m) out.push({ name: m[1].replace('+', '/'), version: m[2], file: `patches/${f}` });
  }
  const pkg = readText(path.join(root, 'package.json')) + readText(path.join(root, 'pnpm-workspace.yaml'));
  for (const m of pkg.matchAll(/["']?((?:@[\w.-]+\/)?[\w.-]+)@(\d[\w.-]*)["']?:\s*["']?([^"'\s,]+\.patch)/g)) out.push({ name: m[1], version: m[2], file: m[3] });
  for (const m of pkg.matchAll(/patch:((?:@[\w.-]+\/)?[\w.-]+)@npm(?:%3A|:)([^#"]+)#([^"]+?\.patch)/g)) out.push({ name: m[1], version: decodeURIComponent(m[2]), file: m[3] });
  return out.filter((p, i) => out.findIndex((x) => x.name === p.name && x.version === p.version) === i);
}

export function findProjectRoot(start = process.cwd()) {
  let d = path.resolve(start);
  for (;;) {
    if (exists(path.join(d, 'package.json'))) return d;
    const up = path.dirname(d);
    if (up === d) return path.resolve(start);
    d = up;
  }
}

export function detectPackageManager(root) {
  const pkg = readJson(path.join(root, 'package.json'), {});
  const declared = typeof pkg.packageManager === 'string' ? pkg.packageManager.split('@')[0] : null;
  const locks = [
    ['pnpm', 'pnpm-lock.yaml'], ['yarn', 'yarn.lock'], ['bun', 'bun.lockb'], ['bun', 'bun.lock'],
    ['npm', 'package-lock.json'], ['npm', 'npm-shrinkwrap.json'],
  ].filter(([, f]) => exists(path.join(root, f)));
  const fromLock = locks[0] ? locks[0][0] : null;
  const name = fromLock || declared || 'npm';
  return {
    name,
    lockfile: locks[0] ? locks[0][1] : null,
    lockfiles: locks.map(([, f]) => f),
    declared,
    conflict: locks.length > 1 && new Set(locks.map(([n]) => n)).size > 1,
  };
}

/** Command prefix to run a local binary through the project's package manager. */
export function execPrefix(pm) {
  switch (pm) {
    case 'pnpm': return ['pnpm', 'exec'];
    case 'yarn': return ['yarn'];
    case 'bun': return ['bunx'];
    default: return ['npx', '--no-install'];
  }
}

export function installCommand(pm, { frozen = true, berry = false } = {}) {
  switch (pm) {
    case 'pnpm': return frozen ? ['pnpm', 'install', '--frozen-lockfile'] : ['pnpm', 'install'];
    case 'yarn': return frozen ? ['yarn', 'install', berry ? '--immutable' : '--frozen-lockfile'] : ['yarn', 'install'];
    case 'bun': return frozen ? ['bun', 'install', '--frozen-lockfile'] : ['bun', 'install'];
    default: return frozen ? ['npm', 'ci'] : ['npm', 'install'];
  }
}

export function runScriptCommand(pm, script) {
  return pm === 'npm' ? ['npm', 'run', script] : pm === 'bun' ? ['bun', 'run', script] : [pm, 'run', script];
}

// ---------------------------------------------------------------- processes

function quoteWin(a) {
  if (a === '') return '""';
  return /[\s"&|<>^()%!]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;
}

/**
 * Runs a command and captures output. Never throws.
 * `projectNode` (a folder or a node binary) is put first on PATH for the child,
 * so a project that needs an older Node can be built while these scripts run on a newer one.
 */
function childEnvironment(env, projectNode) {
  const childEnv = { ...process.env, ...env, CI: process.env.CI ?? 'true', NG_CLI_ANALYTICS: 'false', FORCE_COLOR: '0' };
  if (projectNode) {
    const dir = fs.existsSync(projectNode) && fs.statSync(projectNode).isFile() ? path.dirname(projectNode) : projectNode;
    const key = Object.keys(childEnv).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    childEnv[key] = dir + path.delimiter + (childEnv[key] || '');
  }
  return childEnv;
}

export function run(cmd, args = [], { cwd = process.cwd(), timeoutMs = 30 * 60 * 1000, env = {}, projectNode = process.env.AMM_PROJECT_NODE } = {}) {
  const started = Date.now();
  const childEnv = childEnvironment(env, projectNode);
  const isWin = process.platform === 'win32';
  const res = isWin
    ? spawnSync([cmd, ...args].map(quoteWin).join(' '), { cwd, env: childEnv, shell: true, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, windowsHide: true })
    : spawnSync(cmd, args, { cwd, env: childEnv, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024 });
  return {
    command: [cmd, ...args].join(' '),
    code: res.status === null ? (res.error ? 127 : 124) : res.status,
    timedOut: res.error?.code === 'ETIMEDOUT' || (res.signal === 'SIGTERM' && Date.now() - started >= timeoutMs),
    error: res.error ? res.error.message : null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    durationMs: Date.now() - started,
  };
}

/** Like run(), without blocking, for several short lookups at a time. Resolves to { code, stdout, stderr }. */
export function runAsync(cmd, args = [], { cwd = process.cwd(), timeoutMs = 120000, env = {}, projectNode = process.env.AMM_PROJECT_NODE } = {}) {
  return new Promise((resolve) => {
    const options = { cwd, env: childEnvironment(env, projectNode), timeout: timeoutMs, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] };
    const child = process.platform === 'win32' ? spawn([cmd, ...args].map(quoteWin).join(' '), { ...options, shell: true }) : spawn(cmd, args, options);
    const out = [], err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => resolve({ code: 127, stdout: '', stderr: e.message }));
    child.on('close', (code) => resolve({ code: code ?? 124, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }));
  });
}

export function tail(text, lines = 40) {
  const arr = String(text).split(/\r?\n/);
  return arr.slice(Math.max(0, arr.length - lines)).join('\n');
}

export function git(root, args) { return run('git', args, { cwd: root, timeoutMs: 60000 }); }

export function gitStatus(root) {
  const r = git(root, ['status', '--porcelain']);
  if (r.code !== 0) return { isRepo: false, clean: false, files: [], error: r.stderr.trim() };
  const files = r.stdout.split(/\r?\n/).filter(Boolean);
  return { isRepo: true, clean: files.length === 0, files };
}

/** Status lines outside .migration/, whose files change on every script run. */
export function projectChanges(status) { return status.files.filter((l) => !/[\s"/]\.migration(\/|"?$)/.test(l)); }

// ---------------------------------------------------------------- .migration state

export function migrationDir(root) {
  const d = path.join(root, MIGRATION_DIR_NAME);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function loadState(root) {
  return readJson(path.join(root, MIGRATION_DIR_NAME, 'state.json'), null);
}

export function saveState(root, patch) {
  const file = path.join(migrationDir(root), 'state.json');
  const cur = readJson(file, { schema: 1, createdAt: new Date().toISOString() });
  const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  writeJson(file, next);
  return next;
}

export function appendLog(root, line) {
  const file = path.join(migrationDir(root), 'MIGRATION_LOG.md');
  if (!exists(file)) {
    const tpl = readText(path.join(SKILL_ROOT, 'templates', 'MIGRATION_LOG.md'), '# Migration log\n\n');
    fs.writeFileSync(file, tpl.endsWith('\n') ? tpl : tpl + '\n');
  }
  fs.appendFileSync(file, `- ${new Date().toISOString()} ${line}\n`);
}

// ---------------------------------------------------------------- data

export function loadData(name) {
  const file = path.join(DATA_DIR, name);
  if (!exists(file)) fail(`Missing ${file}. Run: node ${rel(process.cwd(), path.join(SKILL_ROOT, 'scripts', 'refresh-data.mjs'))}`);
  return readJson(file);
}

export function hopId(from, to) { return `v${from}-to-v${to}`; }

/** Majors that actually exist (Angular 3 was never released). */
export function hopPath(fromMajor, toMajor) {
  const majors = [];
  for (let m = fromMajor; m <= toMajor; m++) if (m !== 3 && m >= 2) majors.push(m);
  const hops = [];
  for (let i = 0; i < majors.length - 1; i++) hops.push({ from: majors[i], to: majors[i + 1], id: hopId(majors[i], majors[i + 1]) });
  return hops;
}

export function nowIso() { return new Date().toISOString(); }
