#!/usr/bin/env node
// Records the state of the project BEFORE any migration change: install, type-check, build,
// tests (with counts), lint, e2e, SSR render, bundle sizes. Failures are recorded as pre-existing.

import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, exists, findProjectRoot, git, gitStatus, projectChanges,
  saveState, appendLog, nowIso, migrationDir,
} from './lib/common.mjs';
import { loadGateConfig, runChecks, peerMismatches } from './lib/gates.mjs';

const HELP = `
Usage: node <skill>/scripts/baseline.mjs [--root <dir>] [--force] [--only build,test] [--project-node <dir>]

Runs every available check on the untouched project and writes .migration/baseline.json.
Refuses to run when the tree is dirty or a baseline already exists (use --force to redo it,
for example after the user fixed a pre-existing failure on purpose).
Commands can be overridden in .migration/gate.config.json (see references/verification-gates.md).
--project-node puts another Node first on PATH for the project's commands (old projects).
`;

const args = parseArgs(process.argv.slice(2), ['help', 'force']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
if (args['project-node']) process.env.AMM_PROJECT_NODE = path.resolve(String(args['project-node']));
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
if (!profile) fail('No .migration/profile.json. Run detect.mjs first.');
const file = path.join(migrationDir(root), 'baseline.json');
if (exists(file) && !args.force) fail('A baseline already exists. Use --force only if the user asked to re-record it.');
const st = gitStatus(root);
const dirty = projectChanges(st);
if (st.isRepo && dirty.length) fail(`Working tree is dirty (${dirty.length} files). Commit or stash first.`);

const cfg = loadGateConfig(root);
const only = args.only ? String(args.only).split(',') : null;
const out = await runChecks(root, profile, cfg, { label: 'baseline', logDir: path.join(root, '.migration', 'logs'), onlyChecks: only });
const install = out.results.find((r) => r.check === 'install');
if (install && install.status !== 'pass') {
  fail(`The untouched project does not install, so nothing else could be checked and no baseline was written.
Log: ${install.log}
Usual causes: the wrong Node.js version (switch, or --project-node <dir>), a lockfile that does not match package.json, a private
registry without access, a postinstall script. If the project really installs another way, set it in .migration/gate.config.json:
{ "commands": { "install": ["npm", "install"] } }. Changing the project itself needs the user's OK and its own commit.`);
}
const commit = st.isRepo ? git(root, ['rev-parse', 'HEAD']).stdout.trim() : null;
const preExisting = out.results.filter((r) => r.status !== 'pass' && r.status !== 'skip').map((r) => ({ check: r.check, project: r.project, status: r.status, log: r.log }));

const baseline = {
  generatedAt: nowIso(), commit, node: process.versions.node,
  angular: profile.angular.core?.installed || profile.angular.core?.declared || null,
  config: cfg, ...out, preExisting,
};
baseline.peerMismatches = peerMismatches(root);
writeJson(file, baseline);
saveState(root, { baselineAt: baseline.generatedAt, baselineCommit: commit, phase: 'baseline-done' });
appendLog(root, `baseline at ${commit?.slice(0, 8) || 'n/a'}: ${out.results.map((r) => `${r.check}${r.project !== '*' ? `(${r.project})` : ''}=${r.status}`).join(', ')}; tests ${out.testCounts.passed}/${out.testCounts.total}; pre-existing failures: ${preExisting.length}`);

console.log(`Baseline at ${commit || 'no git'} on Node ${process.versions.node}`);
for (const r of out.results) console.log(`  ${r.status.padEnd(7)} ${r.check} ${r.project}${r.summary ? ` — ${r.summary}` : ''}`);
for (const s of out.skipped) console.log(`  skipped ${s.check} — ${s.reason}`);
console.log(`Tests: ${out.testCounts.passed} passed, ${out.testCounts.failed} failed, ${out.testCounts.skipped} skipped, ${out.testCounts.total} total (${out.testCounts.parsed} runs parsed)`);
if (out.bundle) console.log(`Bundle: ${(out.bundle.totalBytes / 1024).toFixed(0)} KiB in ${out.bundle.files} files`);
if (preExisting.length) console.log(`Pre-existing failures (log them, do not fix silently): ${preExisting.map((p) => `${p.check}:${p.project}`).join(', ')}`);
console.log('Wrote .migration/baseline.json');
