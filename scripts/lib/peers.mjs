// Angular peer ranges: which majors a package version accepts, and where in a hop it has to move.
//
// ng update stops when the peer range of an installed package does not allow a new version, with one
// exception in its source (knownPeerCompatibleList, CLI 8 to 22): a range on the @angular/core group is
// read as if it allowed one more major. From CLI 22.1 on that holds for @angular/core itself only, not
// for @angular/common, router and the rest of its group. So NgRx may follow core in its own command, but a package with
// a strict peer on @angular/cli, a builder, Material or the CDK has to be in the same command as it.

import { satisfies, parseVersion, compareVersions, minVersionOf } from './common.mjs';

const CLI_PACKAGES = /^@angular\/(cli|build|ssr|pwa)$|^@angular-devkit\/(core|schematics|build-angular)$|^@schematics\/angular$/;
const MATERIAL_PACKAGES = /^@angular\/(cdk|material)$/;
const CORE_PACKAGES = /^@angular\/(core|common|compiler|compiler-cli|forms|animations|platform-browser|platform-browser-dynamic|platform-server|router|localize|service-worker|elements|language-service|upgrade)$/;

/** Does ng update to `major` let a range on this package pass for one more major? */
const lenient = (name, major) => (major >= 22 ? name === '@angular/core' : CORE_PACKAGES.test(name));

/** Peer ranges on Angular itself. Optional ones count only when there is nothing else. */
export function angularPeers(entry) {
  const all = Object.entries(entry?.peerDependencies || {}).filter(([n]) => CORE_PACKAGES.test(n) || CLI_PACKAGES.test(n) || MATERIAL_PACKAGES.test(n));
  const required = all.filter(([n]) => !entry.peerDependenciesMeta?.[n]?.optional);
  return Object.fromEntries(required.length ? required : all);
}

/** The version of an Angular package to test a peer range with, for one major. */
function probe(name, major, versions) {
  const v = versions.majors[major] || {};
  return (CLI_PACKAGES.test(name) ? v.cli : MATERIAL_PACKAGES.test(name) ? v.material : v.latest) || `${major}.0.0`;
}

/** true / false, or null when the version declares no Angular peer. */
export function acceptsMajor(entry, major, versions) {
  const peers = Object.entries(angularPeers(entry));
  if (!peers.length) return null;
  return peers.every(([n, range]) => satisfies(probe(n, major, versions), range));
}

/** Packages whose maintainers ask for the same command as core. */
const WITH_CORE = /^(@angular-eslint\/|angular-eslint$)/;

/** Where a package that must change goes: with core, with Material, or after both. */
function placement(name, entry, major, previous, versions) {
  if (WITH_CORE.test(name)) return 'with';
  const blocking = Object.entries(angularPeers(entry)).filter(([n, range]) => !satisfies(probe(n, major, versions), range)
    && !(lenient(n, major) && satisfies(probe(n, previous, versions), range)));
  if (blocking.some(([n]) => !MATERIAL_PACKAGES.test(n))) return 'with';
  return blocking.length ? 'material' : 'after';
}

export function peerText(entry) {
  const peers = Object.entries(angularPeers(entry));
  if (!peers.length) return null;
  const ranges = [...new Set(peers.map(([, r]) => r))];
  return ranges.length === 1 ? ranges[0] : peers.map(([n, r]) => `${n} ${r}`).join(', ');
}

/** Peers the project has to provide: jest and the like, or an Angular package it does not have yet, such as the CDK. */
export function otherPeers(entry, declared = {}) {
  return Object.fromEntries(Object.entries(entry?.peerDependencies || {}).filter(([n]) => (/^@angular\//.test(n) && !(n in declared)) || !/^(@angular\/|@angular-devkit\/|@schematics\/|typescript$|zone\.js$|tslib$)/.test(n)).filter(([n]) => !entry.peerDependenciesMeta?.[n]?.optional));
}

/** True when the version cannot be installed next to the Material/CDK of `major`. */
export const rejectsMaterial = (entry, major, versions) => Object.entries(angularPeers(entry)).some(([n, range]) => MATERIAL_PACKAGES.test(n) && !satisfies(probe(n, major, versions), range));

export const isOpenEnded = (entry) => Object.values(angularPeers(entry)).some((r) => /^\s*(>=?\s*\d|\*)/.test(r) && !/</.test(r));

const newest = (list) => {
  const stable = list.filter((x) => !parseVersion(x.version)?.pre);
  return stable[stable.length - 1] || list[list.length - 1] || null;
};

/** Known to publish one major per Angular major, also where the peer range does not say so. */
const FAMILIES = /^(@ngrx\/|@angular-eslint\/|angular-eslint$)/;

/**
 * Walks the hops for one package. `list` holds its versions, oldest first, with peerDependencies.
 * Per target major:
 *   best  newest version for that major
 *   move  none    the version in use at that point still fits
 *         before  `version` accepts the old and the new major: update it first, in its own commit
 *         with    same `ng update` command as core
 *         material same `ng update` command as Material/CDK
 *         after   its own command after core
 *         blocked no version fits
 *         unknown the version in use declares no Angular range and no newer one helps: nothing stops the
 *                 update, and nothing says it works
 * `viewEngine`: the installed version ships View Engine code only, which stops working in v16 whatever its range says.
 */
export function planMoves({ name, list, current, from, targets, versions, viewEngine = false }) {
  const major = (x) => parseVersion(x?.version)?.major;
  const withPeer = list.filter((x) => Object.keys(angularPeers(x)).length);
  // Families such as NgRx and angular-eslint publish one major per Angular major. Some of their
  // releases declare no Angular peer, so the major itself is the only hint.
  const lastOfMajor = new Map(withPeer.filter((x) => !parseVersion(x.version)?.pre).map((x) => [major(x), x]));
  const majors = [...lastOfMajor.keys()].filter((m) => m >= 12 && m <= versions.latestMajor);
  const followsAngular = FAMILIES.test(name) || majors.length >= 2 && majors.every((m) => acceptsMajor(lastOfMajor.get(m), m, versions) && acceptsMajor(lastOfMajor.get(m), m + 2, versions) === false);

  let inUse = list.find((x) => x.version === current) || null;
  let previous = from;
  const out = {};
  for (const m of targets) {
    const legacy = viewEngine && m >= 16 && inUse?.version === current;
    // Releases that ask for Angular 13 or later are Ivy builds: the CLI has not built View Engine libraries since then.
    const ivy = (x) => Object.values(angularPeers(x)).some((r) => parseVersion(minVersionOf(r))?.major >= 13);
    // Never propose a version older than the one in use: old releases often have open-ended ranges.
    const compatible = withPeer.filter((x) => acceptsMajor(x, m, versions) && (!inUse || compareVersions(x.version, inUse.version) >= 0) && (!legacy || ivy(x)));
    const sameMajor = followsAngular ? list.filter((x) => major(x) === m && acceptsMajor(x, m, versions) !== false) : [];
    const best = newest(sameMajor) || newest(compatible);
    const accepted = legacy ? false : inUse ? acceptsMajor(inUse, m, versions) : null;
    const old = inUse?.version || null;
    let move = 'none', version = null;
    if (!best) move = accepted ? 'none' : accepted === null && inUse ? 'unknown' : 'blocked';
    else if (best === inUse) move = 'none';
    else if (accepted === null && !followsAngular && inUse) move = 'unknown';
    else if (followsAngular ? major(inUse) !== m : accepted === false) {
      // The smallest step that accepts both majors: the newest release of the lowest major that does.
      const both = followsAngular ? [] : compatible.filter((x) => acceptsMajor(x, previous, versions));
      const stable = both.filter((x) => !parseVersion(x.version).pre);
      const lowest = Math.min(...(stable.length ? stable : both).map(major));
      const bridge = newest(both.filter((x) => major(x) === lowest));
      move = bridge ? 'before' : placement(name, inUse, m, previous, versions);
      version = (bridge || best).version;
      inUse = bridge || best;
    }
    // ng update lets some ranges pass for one more major (`lenient`), so a missing major can be bridged.
    const bridged = move === 'blocked' && !legacy && !!inUse && Object.entries(angularPeers(inUse)).every(([n, range]) => lenient(n, m) && satisfies(probe(n, previous, versions), range));
    const later = move === 'blocked' ? targets.find((t) => t > m && withPeer.some((x) => acceptsMajor(x, t, versions) && (!inUse || compareVersions(x.version, inUse.version) >= 0))) || null : null;
    // Already out of range before this hop: the project runs with it today, against its declared range.
    const outside = move === 'blocked' && !!inUse && acceptsMajor(inUse, previous, versions) === false;
    out[m] = { viewEngine: legacy, old, bridged, outside, later, best, compatible: compatible.length, move, version, inUse, previous };
    previous = m;
  }
  return { perTarget: out, followsAngular };
}

/**
 * Packages a release needs at its own version but that were never published (Nx 19.8.15 needs @nrwl/js@19.8.15).
 * `view(name, version)` returns the dependencies, null when that version does not exist, undefined when unknown.
 */
export async function missingFromRelease(version, names, view) {
  const lists = await Promise.all(names.map(async (n) => [n, await view(n, version)]));
  const missing = lists.filter(([, d]) => d === null).map(([n]) => n);
  const same = new Set(lists.flatMap(([, d]) => Object.entries(d || {}).filter(([, v]) => v === version).map(([n]) => n)).filter((n) => !names.includes(n)));
  for (const [n, d] of await Promise.all([...same].map(async (n) => [n, await view(n, version)]))) if (d === null) missing.push(n);
  return missing;
}

/**
 * Nx version for one Angular major. `rows` is the Nx/Angular matrix of the hop, newest Angular minor first.
 * The first Nx major that supports any minor of the Angular major moves Angular there by itself; a later Nx can jump further.
 * Returns { version, stay, via }: stay when the Nx in use already supports it, via for Nx majors in between.
 */
export function pickNx(rows, current, all) {
  const stable = all.filter((v) => parseVersion(v) && !parseVersion(v).pre).sort(compareVersions);
  const ranges = rows.map((r) => ({ ...r, range: r.nxRange.replace(/\s*<=\s*latest/, '') }));
  if (current && ranges.some((r) => satisfies(current, r.range))) return { version: current, stay: true, via: [] };
  // The lowest Nx major wins; inside one major the row of the newest Angular minor.
  const lowest = (r) => { const v = stable.find((x) => satisfies(x, r.range) && (!current || compareVersions(x, current) >= 0)); return v ? parseVersion(v).major : Infinity; };
  for (const r of [...ranges].sort((a, b) => lowest(a) - lowest(b) || 0)) {
    const exact = stable.includes(r.nxRecommended) ? r.nxRecommended : null;
    const supported = stable.filter((v) => satisfies(v, r.range));
    const version = exact || supported.filter((v) => parseVersion(v).major === parseVersion(supported[0]).major).pop();
    if (!version || (current && compareVersions(version, current) < 0)) continue;
    const via = [];
    if (current) for (let m = parseVersion(current).major + 1; m < parseVersion(version).major; m++) { const v = stable.filter((x) => parseVersion(x).major === m).pop(); if (v) via.push(v); }
    return { version, stay: false, via };
  }
  return null;
}

const LEADS = [[/^@ngrx\//, ['@ngrx/store']], [/^(@angular-eslint\/|angular-eslint$)/, ['angular-eslint', '@angular-eslint/schematics']]];

/** Packages to name in one command: families with a package group are named by their lead only. */
export function commandNames(names) {
  const out = [];
  for (const n of names) {
    const family = LEADS.find(([re]) => re.test(n));
    const leads = family ? family[1].filter((l) => names.includes(l)) : [];
    if (!leads.length || leads.includes(n)) out.push(n);
  }
  return out;
}

