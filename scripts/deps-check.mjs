#!/usr/bin/env node
// For every third-party dependency that declares an Angular peer dependency, finds which of its
// published versions support each Angular major on the path. Uses `npm view` so private registries
// and .npmrc auth work as they do for the project. Writes .migration/deps-check.json. Read-only.

import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, findProjectRoot, run, satisfies, compareVersions,
  parseVersion, minVersionOf, loadData, appendLog, nowIso, migrationDir,
} from './lib/common.mjs';

const HELP = `
Usage: node <skill>/scripts/deps-check.mjs --to <major> [--from <major>] [--only a,b] [--root <dir>]

For each dependency with an Angular peer range (from npm view), reports per target major:
  - whether the installed version already accepts it
  - the newest published version that accepts it
  - the first hop with no compatible version at all ("blockedAt": stop and ask there)
Packages that ng update moves itself (@angular/*, @angular-devkit/*, @schematics/angular,
typescript, zone.js, rxjs, tslib) are skipped.
`;

const args = parseArgs(process.argv.slice(2), ['help']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
const versions = loadData('versions.json');
const to = Number(args.to || versions.latestMajor);
const from = Number(args.from || profile?.start?.angularMajor || 0);
if (!from) fail('Unknown start major. Run detect.mjs first or pass --from.');

const SKIP = /^(@angular\/(?!fire|flex-layout|material-moment-adapter|google-maps|youtube-player)|@angular-devkit\/|@schematics\/angular$|typescript$|zone\.js$|rxjs$|tslib$|@types\/)/;
const pkg = readJson(path.join(root, 'package.json'), {});
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
for (const lib of profile?.workspace?.publishableLibs || []) for (const [n, r] of Object.entries(lib.peerDependencies || {})) if (!(n in deps)) deps[n] = r;
let names = Object.keys(deps).filter((n) => !SKIP.test(n));
if (args.only) names = String(args.only).split(',').map((s) => s.trim());

const targets = [];
for (let m = from + 1; m <= to; m++) if (m !== 3) targets.push(m);
const pm = profile?.packageManager?.name || 'npm';

function installedVersion(name) {
  return readJson(path.join(root, 'node_modules', ...name.split('/'), 'package.json'), null)?.version || null;
}

function angularPeer(peers) {
  if (!peers) return null;
  return peers['@angular/core'] || peers['@angular/common'] || peers['@angular/cdk'] || null;
}

const results = [];
let i = 0;
for (const name of names) {
  i++;
  process.stderr.write(`[${i}/${names.length}] ${name}\n`);
  // `npm view name@*` resolves to the latest dist-tag only, so list every version first and then
  // query a sample: the newest stable and newest prerelease of each major, plus the declared version.
  const vr = run('npm', ['view', name, 'versions', '--json'], { cwd: root, timeoutMs: 120000 });
  if (vr.code !== 0) { results.push({ name, error: (vr.stderr || vr.stdout).split('\n').find(Boolean) || `exit ${vr.code}` }); continue; }
  let all;
  try { all = JSON.parse(vr.stdout || '[]'); } catch { results.push({ name, error: 'unparseable npm view versions output' }); continue; }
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
  const sample = new Set([...byMajor.values()].flatMap((e) => [e.stable, e.pre && (!e.stable || compareVersions(e.pre, e.stable) > 0) ? e.pre : null]).filter(Boolean));
  for (const v of [installedVersion(name), declaredMin]) if (v && all.includes(v)) sample.add(v);
  let list = [];
  const chunks = []; const arr = [...sample]; for (let k = 0; k < arr.length; k += 40) chunks.push(arr.slice(k, k + 40));
  let failed = null;
  for (const c of chunks) {
    const r = run('npm', ['view', `${name}@${c.join(' || ')}`, 'version', 'peerDependencies', 'deprecated', '--json'], { cwd: root, timeoutMs: 120000 });
    if (r.code !== 0) { failed = (r.stderr || r.stdout).split('\n').find(Boolean) || `exit ${r.code}`; break; }
    try { const j = JSON.parse(r.stdout || '[]'); list.push(...(Array.isArray(j) ? j : [j])); } catch { failed = 'unparseable npm view output'; break; }
  }
  if (failed) { results.push({ name, error: failed }); continue; }
  list = list.filter((x) => x && x.version).sort((a, b) => compareVersions(a.version, b.version));
  const withPeer = list.filter((x) => angularPeer(x.peerDependencies));
  if (!withPeer.length) continue; // not Angular-coupled
  const current = installedVersion(name) || declaredMin;
  const curEntry = list.find((x) => x.version === current) || null;
  const perTarget = {};
  let blockedAt = null;
  for (const m of targets) {
    const probe = versions.majors[m]?.latest || `${m}.0.0`;
    const compat = withPeer.filter((x) => satisfies(probe, angularPeer(x.peerDependencies)));
    const stableCompat = compat.filter((x) => !parseVersion(x.version)?.pre);
    const best = stableCompat[stableCompat.length - 1] || compat[compat.length - 1] || null;
    const curRange = angularPeer(curEntry?.peerDependencies);
    perTarget[m] = {
      currentAccepts: curRange ? satisfies(probe, curRange) : null,
      best: best?.version || null,
      bestPeer: best ? angularPeer(best.peerDependencies) : null,
      openEnded: best ? /^>=?\s*\d/.test(angularPeer(best.peerDependencies)) && !/</.test(angularPeer(best.peerDependencies)) : false,
      prerelease: !!(best && parseVersion(best.version)?.pre),
      count: compat.length,
    };
    if (!best && blockedAt == null) blockedAt = m;
  }
  const stableList = list.filter((x) => !parseVersion(x.version)?.pre);
  const latest = stableList[stableList.length - 1] || list[list.length - 1];
  results.push({
    name, declared: deps[name], current,
    currentPeer: angularPeer(curEntry?.peerDependencies),
    currentDeprecated: curEntry?.deprecated || null,
    latest: latest?.version, latestDeprecated: latest?.deprecated || null,
    perTarget, blockedAt,
  });
}

migrationDir(root);
const out = { generatedAt: nowIso(), from, to, packageManager: pm, packages: results };
writeJson(path.join(root, '.migration', 'deps-check.json'), out);
const blocked = results.filter((x) => x.blockedAt);
const errors = results.filter((x) => x.error);
appendLog(root, `deps-check: ${results.length} Angular-coupled packages, ${blocked.length} blocked, ${errors.length} lookup errors`);

console.log(`Checked ${names.length} dependencies; ${results.filter((x) => !x.error).length} declare an Angular peer range.`);
for (const x of results.filter((y) => !y.error)) {
  const row = targets.map((m) => {
    const t = x.perTarget[m];
    return `v${m}:${t.currentAccepts ? 'ok' : t.best ? `→${t.best}${t.openEnded ? '*' : ''}${t.prerelease ? ' (pre)' : ''}` : 'NONE'}`;
  }).join(' ');
  console.log(`  ${x.name}@${x.current} ${row}${x.currentDeprecated ? ' [deprecated]' : ''}`);
}
if (blocked.length) {
  console.log('Blocked (no published version supports that major; stop and ask at that hop):');
  for (const b of blocked) console.log(`  ${b.name} at v${b.blockedAt}`);
}
for (const e of errors) console.log(`  lookup failed: ${e.name}: ${e.error}`);
console.log('(* = open-ended peer range such as ">=14": accepted on paper, not necessarily tested by the author)');
console.log('Wrote .migration/deps-check.json');
process.exit(0);
