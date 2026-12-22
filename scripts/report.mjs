#!/usr/bin/env node
// Writes MIGRATION_REPORT.md (project root) from .migration/ state, gates, checklists and git history.

import fs from 'node:fs';
import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, readText, exists, findProjectRoot, git, loadState, SKILL_ROOT, nowIso, appendLog,
} from './lib/common.mjs';
import { summarize } from './lib/checklist.mjs';

const HELP = `
Usage: node <skill>/scripts/report.mjs [--root <dir>] [--out MIGRATION_REPORT.md]
Builds the final report from .migration/. It does not push, open PRs or publish.
`;
const args = parseArgs(process.argv.slice(2), ['help']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const state = loadState(root);
if (!state) fail('No .migration/state.json.');
const profile = readJson(path.join(root, '.migration', 'profile.json'), {});
const baseline = readJson(path.join(root, '.migration', 'baseline.json'), {});
const rootPkg = readJson(path.join(root, 'package.json'), {});
const pv = (n) => readJson(path.join(root, 'node_modules', ...n.split('/'), 'package.json'), {}).version || rootPkg.dependencies?.[n] || rootPkg.devDependencies?.[n] || null;

const L = [];
L.push(`Generated ${nowIso()} by report.mjs.`);
L.push('');
L.push('## Versions');
L.push('');
L.push('| Package | Before | After |');
L.push('|---|---|---|');
const before = (n) => {
  const m = { '@angular/core': profile.angular?.core, '@angular/cli': profile.angular?.cli, typescript: profile.tooling?.typescript, rxjs: profile.tooling?.rxjs, 'zone.js': profile.tooling?.zonejs, '@angular/material': profile.ecosystem?.material, '@angular/cdk': profile.ecosystem?.cdk }[n];
  return m ? m.installed || m.declared : null;
};
for (const n of ['@angular/core', '@angular/cli', '@angular/material', '@angular/cdk', 'typescript', 'rxjs', 'zone.js', '@angular/ssr', 'nx', '@ngrx/store']) {
  const b = before(n), a = pv(n);
  if (b || a) L.push(`| ${n} | ${b || '-'} | ${a || '-'} |`);
}
L.push(`| Node.js (scripts) | ${baseline.node || '-'} | ${process.versions.node} |`);
L.push('');
L.push('## Hops');
L.push('');
L.push('| Hop | Status | Gate | Checklist | Tag |');
L.push('|---|---|---|---|---|');
for (const h of state.hops || []) {
  const gate = readJson(path.join(root, '.migration', 'gates', `hop-${h.to}.json`), null);
  const cl = readJson(path.join(root, '.migration', 'checklists', `hop-${h.to}.json`), null);
  const s = cl ? summarize(cl) : null;
  const tag = `migration/v${h.to}-green`;
  const hasTag = git(root, ['rev-parse', '-q', '--verify', `refs/tags/${tag}`]).code === 0;
  L.push(`| ${h.id} | ${h.status} | ${gate ? `${gate.passed ? 'passed' : 'FAILED'}${gate.partial ? ', partial' : ''} (attempt ${gate.attempt})` : '-'} | ${s ? `${s.coverage}% (${s.done} done, ${s.na} n/a, ${s.open} open)` : '-'} | ${hasTag ? tag : '-'} |`);
}
L.push('');
L.push('## Commits');
L.push('');
const range = state.baselineCommit ? `${state.baselineCommit}..HEAD` : 'HEAD~50..HEAD';
const log = git(root, ['log', '--no-merges', '--pretty=format:%h %s', range]).stdout.split(/\r?\n/).filter(Boolean);
const auto = log.filter((l) => /^\w+ (Update |Migrate |Remove |Replace |Add |Updat|Migrat|Angular CLI|ng update|nx migrate|chore\(deps\)|build\(deps\))/i.test(l));
L.push(`${log.length} commits since the baseline; ${auto.length} look like tool-generated updates or migrations, ${log.length - auto.length} manual.`);
L.push('');
for (const l of log.slice(0, 200)) L.push(`- ${l}`);
L.push('');
L.push('## Approved exceptions');
L.push('');
const cfg = readJson(path.join(root, '.migration', 'gate.config.json'), {});
const exc = [...(cfg.allowedDiffPatterns || []).map((a) => `${a.pattern} in ${a.file || 'any file'} — ${a.reason || 'no reason'} (approved by ${a.approvedBy || '?'})`),
  ...Object.entries(cfg.skipReasons || {}).map(([k, v]) => `check ${k} skipped — ${v}`)];
const logText = readText(path.join(root, '.migration', 'MIGRATION_LOG.md'));
const logged = logText.split('\n').filter((l) => /exception|approved|--force|legacy-peer-deps/i.test(l));
if (!exc.length && !logged.length) L.push('None.');
for (const e of exc) L.push(`- ${e}`);
for (const e of logged) L.push(`- log: ${e.replace(/^- /, '')}`);
L.push('');
L.push('## Pre-existing failures (from the baseline)');
L.push('');
if (!(baseline.preExisting || []).length) L.push('None.');
for (const p of baseline.preExisting || []) L.push(`- ${p.check} ${p.project}: ${p.status} (log ${p.log})`);
L.push('');
L.push('## Remaining items');
L.push('');
let remaining = 0;
for (const h of state.hops || []) {
  const cl = readJson(path.join(root, '.migration', 'checklists', `hop-${h.to}.json`), null);
  for (const i of (cl?.items || []).filter((x) => x.status === 'open')) { remaining++; L.push(`- ${h.id}: ${i.key} — ${i.text.slice(0, 200)}`); }
}
const lastGate = state.lastGate ? readJson(path.join(root, '.migration', 'gates', `hop-${state.lastGate.hop}.json`), null) : null;
for (const n of lastGate?.notes || []) { remaining++; L.push(`- last gate note: ${n}`); }
if (!remaining) L.push('No open checklist items.');
L.push('');
L.push('## A human must check');
L.push('');
L.push('- Runtime behavior of the main user journeys in a browser (gates prove build and tests, not behavior).');
if (profile.ecosystem?.ssr?.angularSsr || profile.ecosystem?.ssr?.universal?.length) L.push('- SSR in the real environment behind the real proxy/CDN: allowedHosts, trustProxyHeaders, that pages are server-rendered (view source), hydration warnings in the console.');
if ((state.to || 0) >= 22) L.push('- v22 default changes (OnPush default, strict templates, incremental hydration, fetch backend for HttpClient): confirm each choice in the log matches the team\'s intent.');
if (profile.ecosystem?.material) L.push('- Material visual regressions (MDC styles, density, typography, theming).');
if (profile.workspace?.publishableLibs?.length) L.push('- Library peerDependencies ranges and changelog before publishing (publishing is not done by this skill).');
if (profile.ecosystem?.federation?.moduleFederation || profile.ecosystem?.federation?.nativeFederation) L.push('- Host with every remote loaded together in a deployed environment; shared singleton warnings in the console.');
L.push('- Bundle size and performance (Lighthouse or your RUM) against production.');
L.push('');
L.push('## Recommended next steps');
L.push('');
L.push('- Review this branch as a pull request; read this report before the diff.');
L.push('- Clear remaining deprecations listed in the last hop file before the next Angular major.');
if ((profile.ratios?.standalone ?? 1) < 1 || (profile.ratios?.controlFlow ?? 1) < 1) L.push('- Optional modernization (standalone, control flow, signals, inject(), zoneless) as a separate branch: see the skill\'s Phase 4.');

const tpl = readText(path.join(SKILL_ROOT, 'templates', 'MIGRATION_REPORT.md'));
const title = `Angular migration report: ${state.from ?? 'AngularJS'} → ${state.to}`;
const body = tpl.includes('{{REPORT}}') ? tpl.replace('{{TITLE}}', title).replace('{{REPORT}}', L.join('\n')) : `# ${title}\n\n${L.join('\n')}`;
const outFile = path.join(root, String(args.out || 'MIGRATION_REPORT.md'));
fs.writeFileSync(outFile, body + '\n');
appendLog(root, `report written: ${path.basename(outFile)}`);
console.log(`Wrote ${path.relative(root, outFile)} (${(state.hops || []).length} hops, ${remaining} remaining items)`);
