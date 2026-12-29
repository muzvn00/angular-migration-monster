#!/usr/bin/env node
// For every third-party dependency that declares an Angular peer dependency, finds which of its
// published versions support each Angular major on the path. Uses `npm view` so private registries
// and .npmrc auth work as they do for the project. Writes .migration/deps-check.json. Read-only.

import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, findProjectRoot, runAsync, satisfies, compareVersions,
  parseVersion, minVersionOf, loadData, appendLog, nowIso, migrationDir, declaredDeps, fromRegistry, isViewEngineOnly,
} from './lib/common.mjs';
import { pickNx, missingFromRelease, angularPeers, acceptsMajor, peerText, isOpenEnded, otherPeers, rejectsMaterial, planMoves } from './lib/peers.mjs';

const HELP = `
Usage: node <skill>/scripts/deps-check.mjs --to <major> [--from <major>] [--only a,b] [--root <dir>]

For each dependency with an Angular peer range (from npm view), reports per target major:
  - whether the installed version already accepts it
  - the newest published version that accepts it
  - when it has to move: before the hop, with core, with Material, or after core
  - the first hop with no compatible version at all ("blockedAt": stop and ask there)
Packages that ng update or nx migrate moves itself (@angular/*, @angular-devkit/*, @schematics/angular,
@nx/*, typescript, zone.js, rxjs, tslib) are skipped.
`;

const args = parseArgs(process.argv.slice(2), ['help']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
const versions = loadData('versions.json');
const to = Number(args.to || versions.latestMajor);
const from = Number(args.from || profile?.start?.angularMajor || 0);
if (!from && profile?.start?.angularjs) printHelpAndExit('AngularJS only: there are no hops yet, so nothing to check.');
if (!from) fail('Unknown start major. Run detect.mjs first or pass --from.');

const SKIP = /^(@angular\/(?!fire|flex-layout|material-moment-adapter|google-maps|youtube-player)|@angular-devkit\/|@schematics\/angular$|@nx\/|@nrwl\/|nx$|typescript$|zone\.js$|rxjs$|tslib$|@types\/)/;
const deps = declaredDeps(root);
for (const lib of profile?.workspace?.publishableLibs || []) for (const [n, r] of Object.entries(lib.peerDependencies || {})) if (!(n in deps)) deps[n] = r;
let names = Object.keys(deps).filter((n) => !SKIP.test(n));
// Installed from git, a URL or a path: a package of the same name on npm can be something else.
const external = names.filter((n) => !fromRegistry(deps[n])).map((name) => ({ name, declared: deps[name], peer: peerText(readJson(path.join(root, 'node_modules', ...name.split('/'), 'package.json'), null)) }));
names = names.filter((n) => fromRegistry(deps[n]));
if (args.only) names = String(args.only).split(',').map((s) => s.trim());

const targets = [];
for (let m = from + 1; m <= to; m++) if (m !== 3) targets.push(m);
const pm = profile?.packageManager?.name || 'npm';

// No version for later majors, and none needed.
const REPLACED = [
  { name: /^@nguniversal\//, note: 'replaced by @angular/ssr: the v17 CLI migrations do it' },
  { name: /^codelyzer$/, note: 'removed with the TSLint conversion; ng update ignores its peer range' },
];

function installedVersion(name) {
  return readJson(path.join(root, 'node_modules', ...name.split('/'), 'package.json'), null)?.version || null;
}

const firstLine = (r) => (r.stderr || r.stdout).split('\n').find(Boolean) || `exit ${r.code}`;

/** Result for one dependency, or null when it has no Angular peer. */
async function check(name) {
  // A range query returns stable versions only (and `name@*` just the latest), so list all versions
  // first and add the newest prerelease of each major, plus a declared or installed prerelease.
  // `"x": "npm:@scope/y@^1"` installs y under the name x.
  const alias = String(deps[name] || '').match(/^npm:(@?[^@]+)/);
  const published = alias ? alias[1] : name;
  const vr = await runAsync('npm', ['view', published, 'versions', '--json'], { cwd: root });
  if (vr.code !== 0) return { name, error: firstLine(vr) };
  let all;
  try { all = JSON.parse(vr.stdout || '[]'); } catch { return { name, error: 'unparseable npm view versions output' }; }
  if (!Array.isArray(all)) all = [all];
  const byMajor = new Map();
  for (const v of all) {
    const p = parseVersion(v); if (!p) continue;
    const e = byMajor.get(p.major) || {}; const k = p.pre ? 'pre' : 'stable';
    if (!e[k] || compareVersions(v, e[k]) > 0) e[k] = v;
    byMajor.set(p.major, e);
  }
  const declaredExact = (String(deps[name] || '').match(/\d+\.\d+\.\d+(?:-[\w.]+)?/) || [])[0];
  const declaredMin = declaredExact && all.includes(declaredExact) ? declaredExact : minVersionOf(deps[name]);
  const pres = [...byMajor.values()].filter((e) => e.pre && (!e.stable || compareVersions(e.pre, e.stable) > 0)).map((e) => e.pre);
  for (const v of [installedVersion(name), declaredMin]) if (parseVersion(v)?.pre && all.includes(v)) pres.push(v);
  // The range is not `>=0.0.0`: semver reads that as "any stable version" and drops the prereleases.
  // `name` is asked for because npm prints bare values, without peerDependencies, for every version
  // when the first one has a single field out of those requested.
  const r = await runAsync('npm', ['view', `${published}@${['>=0.0.0-0', ...pres].join(' || ')}`, 'name', 'version', 'peerDependencies', 'peerDependenciesMeta', 'deprecated', 'ng-update', '--json'], { cwd: root });
  if (r.code !== 0) return { name, error: firstLine(r) };
  let list;
  try { list = [].concat(JSON.parse(r.stdout || '[]')); } catch { return { name, error: 'unparseable npm view output' }; }
  if (list.some((x) => typeof x !== 'object')) return { name, error: 'npm view returned no peer data' };
  list = list.filter((x) => x && x.version).sort((a, b) => compareVersions(a.version, b.version));
  if (!list.some((x) => Object.keys(angularPeers(x)).length)) return null; // not Angular-coupled
  const current = installedVersion(name) || declaredMin;
  const curEntry = list.find((x) => x.version === current) || null;
  const moves = planMoves({ name, list, current, from, targets, versions, viewEngine: isViewEngineOnly(root, name) });
  const replaced = REPLACED.find((x) => x.name.test(name));
  const perTarget = {};
  let blockedAt = null;
  for (const m of targets) {
    const { viewEngine, old, best, compatible, version, inUse, previous, bridged, outside, later } = moves.perTarget[m];
    const move = moves.perTarget[m].move === 'blocked' && replaced ? 'replaced' : moves.perTarget[m].move;
    const has = (n) => installedVersion(n) || minVersionOf(deps[n]);
    perTarget[m] = {
      ...(move === 'replaced' ? { note: replaced.note } : {}),
      ...(move === 'blocked' ? { bridged, outside, later } : {}),
      ...(viewEngine ? { viewEngine } : {}),
      currentAccepts: acceptsMajor(curEntry, m, versions),
      best: best?.version || null,
      bestPeer: peerText(best),
      openEnded: isOpenEnded(move === 'blocked' ? best : inUse || best),
      // An open range such as >=12 accepts every later Angular: it was written before that version existed.
      ...(move === 'none' && inUse && best && isOpenEnded(inUse) && parseVersion(best.version).major > parseVersion(inUse.version).major ? { newer: best.version } : {}),
      prerelease: !!(best && parseVersion(best.version)?.pre),
      count: compatible,
      move, version,
      ...(version && inUse?.['ng-update']?.migrations ? { migrationsFrom: old } : {}),
      needs: version ? Object.fromEntries(Object.entries(otherPeers(inUse, deps)).filter(([n, range]) => !has(n) || !satisfies(has(n), range))) : {},
      needsMaterial: move === 'with' && rejectsMaterial(inUse, previous, versions),
    };
    if (move === 'blocked' && blockedAt == null) blockedAt = m;
  }
  const stableList = list.filter((x) => !parseVersion(x.version)?.pre);
  const latest = stableList[stableList.length - 1] || list[list.length - 1];
  return {
    name, declared: deps[name], current,
    currentPeer: peerText(curEntry),
    currentDeprecated: curEntry?.deprecated || null,
    latest: latest?.version, latestDeprecated: latest?.deprecated || null,
    followsAngular: moves.followsAngular, perTarget, blockedAt,
  };
}

// A few lookups at a time: each one is a separate npm process.
const found = new Array(names.length);
let next = 0;
await Promise.all(Array.from({ length: Math.min(4, names.length) }, async () => {
  while (next < names.length) {
    const i = next++;
    process.stderr.write(`[${i + 1}/${names.length}] ${names[i]}\n`);
    found[i] = await check(names[i]);
  }
}));
const results = found.filter(Boolean);

// The Nx version of every hop, from the Nx/Angular matrix in data/hops.json.
let nx = null;
if (profile?.workspace?.type === 'nx') {
  const r = await runAsync('npm', ['view', 'nx', 'versions', '--json'], { cwd: root });
  let all = [];
  try { all = JSON.parse(r.stdout); } catch { /* reported below */ }
  const hopsData = loadData('hops.json').hops;
  let now = installedVersion('nx') || installedVersion('@nrwl/workspace') || minVersionOf(deps.nx || deps['@nrwl/workspace']);
  nx = { current: now, plugin: ['@nx/angular', '@nrwl/angular'].find((n) => deps[n]) || null, perTarget: {}, incomplete: {} };
  const nxNames = ['nx', ...Object.keys(deps).filter((n) => n.startsWith('@nx/') && fromRegistry(deps[n]))];
  const seen = new Map();
  const viewRelease = (name, version) => {
    const id = `${name}@${version}`;
    if (!seen.has(id)) seen.set(id, runAsync('npm', ['view', id, 'version', 'dependencies', '--json'], { cwd: root }).then((r) => {
      if (/E404/.test(r.stderr + r.stdout) || (r.code === 0 && !r.stdout.trim())) return null;
      try { return r.code === 0 ? JSON.parse(r.stdout).dependencies || {} : undefined; } catch { return undefined; }
    }));
    return seen.get(id);
  };
  for (const m of targets) {
    const rows = Object.values(hopsData).find((h) => h.to === m)?.generated?.nx || [];
    let pick = all.length && rows.length ? pickNx(rows, now, all) : null;
    // skip releases that cannot be installed
    for (let i = 0; pick && !pick.stay && i < 8; i++) {
      const bad = (await Promise.all([...pick.via, pick.version].map(async (v) => [v, await missingFromRelease(v, nxNames, viewRelease)]))).filter(([, l]) => l.length);
      if (!bad.length) break;
      for (const [v, l] of bad) nx.incomplete[v] = l;
      all = all.filter((v) => !nx.incomplete[v]);
      pick = pickNx(rows, now, all);
    }
    nx.perTarget[m] = pick;
    if (pick) now = pick.version;
  }
}

migrationDir(root);
const out = { generatedAt: nowIso(), from, to, packageManager: pm, packages: results, external, nx };
writeJson(path.join(root, '.migration', 'deps-check.json'), out);
const blocked = results.filter((x) => x.blockedAt);
const errors = results.filter((x) => x.error);
appendLog(root, `deps-check: ${results.length} Angular-coupled packages, ${blocked.length} blocked, ${errors.length} lookup errors`);

console.log(`Checked ${names.length} dependencies; ${results.filter((x) => !x.error).length} declare an Angular peer range.`);
for (const x of results.filter((y) => !y.error)) {
  const row = targets.map((m) => {
    const t = x.perTarget[m];
    return `v${m}:${t.move === 'blocked' ? 'NONE' : t.move === 'replaced' ? 'replaced' : t.move === 'unknown' ? '?' : t.version ? `→${t.version}${{ with: '+', material: '+m', after: '', before: '<' }[t.move]}${t.openEnded ? '*' : ''}${parseVersion(t.version).pre ? ' (pre)' : ''}` : `ok${t.openEnded ? '*' : ''}`}`;
  }).join(' ');
  console.log(`  ${x.name}@${x.current} ${row}${x.currentDeprecated ? ' [deprecated]' : ''}`);
}
if (nx) for (const [v, l] of Object.entries(nx.incomplete)) console.log(`  Nx ${v} skipped: it needs ${l.join(', ')} at the same version, which was never published`);
if (nx) console.log(`  Nx ${nx.current} ${targets.map((m) => { const t = nx.perTarget[m]; return `v${m}:${!t ? '?' : t.stay ? 'ok' : `→${t.version}`}`; }).join(' ')}${nx.plugin ? '' : ' (no @nx/angular: Nx does not move Angular here)'}`);
if (blocked.length) {
  console.log('Blocked (no published version supports that major; stop and ask at that hop):');
  for (const b of blocked) { const t = b.perTarget[b.blockedAt]; console.log(`  ${b.name} at v${b.blockedAt}${t.later ? `, supported again at v${t.later}` : ''}${t.bridged ? ' (ng update lets the version in use pass this hop)' : t.outside ? ' (already out of its range today)' : ''}`); }
}
if (external.length) {
  console.log('Not from the npm registry, check by hand:');
  for (const e of external) console.log(`  ${e.name}: ${e.declared}${e.peer ? ` (Angular ${e.peer})` : ''}`);
}
for (const e of errors) console.log(`  lookup failed: ${e.name}: ${e.error}`);
console.log('(< = before the hop; + = same ng update command as core; +m = same command as Material/CDK; no mark = own command after core)');
if (results.some((x) => !x.error && targets.some((m) => x.perTarget[m].move === 'unknown'))) console.log('(? = the version in use declares no Angular range: it does not stop the update, test it)');
console.log('(* = open-ended peer range such as ">=14": accepted on paper, not necessarily tested by the author)');
console.log('Wrote .migration/deps-check.json');
process.exit(0);
