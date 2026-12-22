#!/usr/bin/env node
// Runs the verification gate for a hop and compares it with the baseline.
// Writes .migration/gates/hop-N.json. Exit 0 = gate passed, 1 = gate failed.

import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, findProjectRoot, git, gitStatus, projectChanges, loadState,
  saveState, appendLog, nowIso, migrationDir, majorOf,
} from './lib/common.mjs';
import { loadGateConfig, runChecks, scanDiff } from './lib/gates.mjs';

const HELP = `
Usage: node <skill>/scripts/verify.mjs --hop <targetMajor|modernize-<name>> [--root <dir>] [--base <git-ref>]
                                     [--only build,test] [--project-node <dir>]

Gate rules (references/verification-gates.md):
  - the installed @angular/core and @angular/cli are on the hop's major
  - the tree is clean, so the gate covers exactly what gets tagged
  - every check that passed in the baseline must pass (pre-existing failures are reported, not blocking)
  - test counts: passed >= baseline passed and total >= baseline total
  - SSR (when present): HTTP 200 with server-rendered markup
  - JS+CSS bundle growth <= bundleGrowthFailPercent (default 20%)
  - added lines contain no new .skip/.only/xit/fit, any, @ts-ignore, eslint-disable unless approved
    in gate.config.json allowedDiffPatterns
  - micro-frontend fleet: every repo in gate.config.json fleet has the same @angular/core version
--base defaults to the previous green tag, else the baseline commit.
--only is for the fix loop: a partial run never makes a hop green.
`;

const args = parseArgs(process.argv.slice(2), ['help']);
if (args.help || !args.hop) printHelpAndExit(HELP, args.help ? 0 : 1);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
if (args['project-node']) process.env.AMM_PROJECT_NODE = path.resolve(String(args['project-node']));
const hop = String(args.hop).replace(/^v(?=\d+$)/, '');
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
const baseline = readJson(path.join(root, '.migration', 'baseline.json'), null);
if (!profile || !baseline) fail('Run detect.mjs and baseline.mjs first.');
const state = loadState(root) || {};
const cfg = loadGateConfig(root);
const only = args.only ? String(args.only).split(',') : null;

const pkg = readJson(path.join(root, 'package.json'), {});
const pkgVersion = (n) => readJson(path.join(root, 'node_modules', ...n.split('/'), 'package.json'), {}).version
  || pkg.dependencies?.[n] || pkg.devDependencies?.[n] || null; // declared range: Yarn PnP has no node_modules

// Read before the checks run: they may write files of their own.
const tree = gitStatus(root);
const changes = projectChanges(tree);
const commit = tree.isRepo ? git(root, ['rev-parse', 'HEAD']).stdout.trim() : null;

const out = await runChecks(root, profile, cfg, { label: `hop-${hop}`, logDir: path.join(root, '.migration', 'logs'), onlyChecks: only });
// Read after the checks: the install step may have changed them.
const now = { core: pkgVersion('@angular/core'), cli: pkgVersion('@angular/cli'), typescript: pkgVersion('typescript') };
const problems = [];
const notes = [];

// 0. The upgrade happened and is committed.
if (/^\d+$/.test(hop)) {
  if (majorOf(now.core) !== Number(hop)) problems.push(`@angular/core is ${now.core || 'not found'}, expected ${hop}.x: the update for this hop did not run or was not installed`);
  if (now.cli && Number(hop) >= 6 && majorOf(now.cli) !== Number(hop)) problems.push(`@angular/cli is ${now.cli}, expected ${hop}.x`);
}
if (changes.length) (only ? notes : problems).push(`uncommitted changes, commit them before the full gate: ${changes.slice(0, 10).map((l) => l.slice(3)).join(', ')}${changes.length > 10 ? ` and ${changes.length - 10} more` : ''}`);

// 1. Regressions against baseline.
const key = (r) => `${r.check}|${r.project}`;
const base = Object.fromEntries(baseline.results.map((r) => [key(r), r]));
for (const r of out.results) {
  if (r.status === 'pass') continue;
  const b = base[key(r)];
  if (r.status === 'skip') { if (b?.status === 'pass') problems.push(`${r.check} ${r.project} passed in the baseline but could not run now: ${r.summary}`); }
  else if (b && b.status !== 'pass') notes.push(`pre-existing: ${r.check} ${r.project} was already ${b.status} in the baseline`);
  else if (r.check === 'ssr') problems.push(`ssr: ${r.summary}`);
  else problems.push(`${r.check} ${r.project}: ${r.status} (log: ${r.log})`);
}
for (const b of baseline.results) {
  if (b.status === 'pass' && !out.results.find((r) => key(r) === key(b)) && !(only && !only.includes(b.check))) {
    const skippedWithReason = cfg.skip.includes(b.check) && cfg.skipReasons[b.check];
    const ssrPassed = out.results.some((r) => r.check === 'ssr' && r.status === 'pass');
    if (b.check === 'build' && b.project.endsWith(':server') && ssrPassed) notes.push(`${b.project} is gone, but the build still produces a server that renders`);
    else if (skippedWithReason) notes.push(`${b.check} ${b.project} skipped by approved config: ${cfg.skipReasons[b.check]}`);
    else problems.push(`${b.check} ${b.project} passed in the baseline but did not run now`);
  }
}

// 2. Test counts.
const bt = baseline.testCounts || {}, nt = out.testCounts;
if (bt.parsed && (!only || only.includes('test'))) {
  if (nt.parsed === 0) problems.push('tests ran in the baseline with parsed counts but no counts were found now');
  else {
    if (nt.passed < bt.passed) problems.push(`fewer passing tests: ${nt.passed} < baseline ${bt.passed}`);
    if (nt.total < bt.total) problems.push(`fewer tests: ${nt.total} < baseline ${bt.total} (missing or deleted tests)`);
    if (nt.skipped > bt.skipped) problems.push(`more skipped tests: ${nt.skipped} > baseline ${bt.skipped}`);
  }
}

// 3. Bundle size.
if (baseline.bundle?.totalBytes && out.bundle?.totalBytes) {
  const growth = ((out.bundle.totalBytes - baseline.bundle.totalBytes) / baseline.bundle.totalBytes) * 100;
  const msg = `bundle ${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% vs baseline (${(baseline.bundle.totalBytes / 1024).toFixed(0)} → ${(out.bundle.totalBytes / 1024).toFixed(0)} KiB)`;
  if (growth > cfg.bundleGrowthFailPercent) problems.push(`${msg}, above ${cfg.bundleGrowthFailPercent}%`); else notes.push(msg);
}

// 4. Diff scan.
const prevTag = (() => {
  const hops = state.hops || [];
  const idx = hops.findIndex((h) => String(h.to) === hop || h.id === hop);
  const prev = idx > 0 ? hops[idx - 1] : null;
  return prev && prev.status === 'green' ? `migration/v${prev.to}-green` : null;
})();
const baseRef = args.base || prevTag || baseline.commit;
let diff = { findings: [] };
if (baseRef && tree.isRepo) {
  diff = scanDiff(root, baseRef, cfg.allowedDiffPatterns || []);
  if (diff.error) notes.push(`diff scan failed: ${diff.error}`);
  for (const f of diff.findings.filter((x) => !x.approved)) problems.push(`new ${f.pattern} in ${f.file}: ${f.line}`);
  for (const f of diff.findings.filter((x) => x.approved)) notes.push(`approved exception ${f.pattern} in ${f.file}`);
}

// 5. Fleet (micro-frontends).
const fleet = [];
for (const r of cfg.fleet || []) {
  const p = path.resolve(root, r.path);
  const v = readJson(path.join(p, 'node_modules', '@angular', 'core', 'package.json'), null)?.version
    || readJson(path.join(p, 'package.json'), {}).dependencies?.['@angular/core'] || null;
  fleet.push({ name: r.name, path: r.path, angularCore: v });
  if (v && now.core && v.replace(/^[\^~]/, '') !== now.core) problems.push(`fleet: ${r.name} has @angular/core ${v}, host has ${now.core}`);
  if (!v) notes.push(`fleet: cannot read @angular/core for ${r.name} (${r.path})`);
}

// 6. Skips without reason.
for (const s of out.skipped) if (/no reason/.test(s.reason)) problems.push(`check ${s.check} skipped without a recorded reason`);

const passed = problems.length === 0;
const attempts = (state.attempts?.[hop] || 0) + 1;
const result = {
  hop, generatedAt: nowIso(), passed, partial: !!only, commit, attempt: attempts, versions: now, base: baseRef,
  problems, notes, ...out, diffScan: diff, fleet,
};
migrationDir(root);
writeJson(path.join(root, '.migration', 'gates', `hop-${hop}.json`), result);
const hopsState = (state.hops || []).map((h) => (String(h.to) === hop || h.id === hop) && h.status !== 'green' ? { ...h, status: !passed ? 'gate-failed' : only ? h.status : 'gate-passed' } : h);
saveState(root, { attempts: { ...(state.attempts || {}), [hop]: attempts }, lastGate: { hop, passed, at: result.generatedAt }, hops: hopsState, currentHop: hopsState.find((h) => String(h.to) === hop)?.id || state.currentHop, phase: 'executing' });
appendLog(root, `gate hop-${hop} attempt ${attempts}${only ? ` (only ${args.only})` : ''}: ${passed ? 'PASSED' : `FAILED (${problems.length} problems)`}`);

console.log(`Gate hop-${hop} (attempt ${attempts}): ${passed ? 'PASSED' : 'FAILED'}`);
console.log(`Versions now: core ${now.core}, cli ${now.cli}, typescript ${now.typescript}`);
for (const r of out.results) console.log(`  ${r.status.padEnd(7)} ${r.check} ${r.project}${r.summary ? ` — ${r.summary}` : ''}`);
console.log(`Tests: ${nt.passed}/${nt.total} passed (baseline ${bt.passed ?? '?'}/${bt.total ?? '?'})`);
for (const p of problems) console.log(`  PROBLEM: ${p}`);
for (const n of notes) console.log(`  note: ${n}`);
if (!passed && attempts >= 3) console.log('Three attempts reached for this gate: stop and ask the user before trying again.');
if (passed && only) console.log('Partial run: run the full gate (no --only) before coverage.mjs can make this hop green.');
console.log(`Wrote .migration/gates/hop-${hop}.json`);
process.exit(passed ? 0 : 1);
