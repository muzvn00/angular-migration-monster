#!/usr/bin/env node
// Builds .migration/MIGRATION_PLAN.md and the hop list in .migration/state.json
// from .migration/profile.json and the skill's data files. Read-only for project code.

import fs from 'node:fs';
import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, readText, writeJson, exists, findProjectRoot, loadData,
  hopPath, satisfies, saveState, appendLog, loadState, SKILL_ROOT, nowIso,
} from './lib/common.mjs';
import { buildChecklist, summarize } from './lib/checklist.mjs';

const HELP = `
Usage: node <skill>/scripts/plan.mjs [--to <major>] [--from <major>] [--root <dir>] [--force-replan]
       node <skill>/scripts/plan.mjs --approve "<who approved, changes requested>"

Reads .migration/profile.json (run detect.mjs first) and writes:
  .migration/MIGRATION_PLAN.md      the plan to show the user
  .migration/checklists/hop-N.json  one checklist per hop (statuses kept if they exist)
  .migration/state.json             target, hop list, phase "planned"
--to defaults to the latest major in data/versions.json.
An approved plan is not overwritten unless --force-replan is given; hops already green are kept.
--approve records the user's approval (only after they approved in the conversation).
`;

const args = parseArgs(process.argv.slice(2), ['help', 'force-replan']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
if (!profile) fail('No .migration/profile.json. Run detect.mjs first.');
const state = loadState(root) || {};
if (args.approve) {
  if (state.phase !== 'planned') fail(`Nothing to approve: phase is ${state.phase || 'unset'}. Run plan.mjs first.`);
  if (args.approve === true) fail('--approve needs a note: who approved and any changes requested.');
  saveState(root, { planApproved: true, phase: 'plan-approved', approvedAt: nowIso(), approval: String(args.approve) });
  appendLog(root, `plan approved: ${args.approve}`);
  console.log('Plan approved and recorded. Continue with Phase 3.');
  process.exit(0);
}
if (state.planApproved && !args['force-replan']) fail('The plan is already approved. Use --force-replan to rebuild it (and get approval again).');

const versions = loadData('versions.json');
const hopsData = loadData('hops.json');
const guide = loadData('update-guide.json');

const from = args.from ? Number(args.from) : profile.start.angularMajor;
const to = args.to ? Number(args.to) : versions.latestMajor;
if (!to || to > versions.latestMajor) fail(`Target ${to} is not a released major (latest is ${versions.latestMajor}).`);
const angularjsOnly = profile.start.angularjs && !profile.angular.core;
if (!from && !angularjsOnly) fail('Cannot tell the current Angular major. Pass --from <major>.');
if (from && from >= to) fail(`Current major ${from} is not below target ${to}. Nothing to upgrade; for modernization see references/modernization/.`);

const hops = from ? hopPath(from, to) : [];
const eco = profile.ecosystem;
const bf = profile.workspace.builderFlags;
const pm = profile.packageManager.name;
const pmx = pm === 'npm' ? 'npx' : pm === 'pnpm' ? 'pnpm exec' : pm === 'bun' ? 'bunx' : 'yarn';

// ---------------------------------------------------------------- cross-hop rules

const rules = [];
const rule = (when, text, source) => rules.push({ when, text, source });
if (profile.start.angularjs) rule('before any hop', 'AngularJS is present: choose hybrid incremental, vertical slice or rewrite first (references/legacy/angularjs-hybrid.md). Run the hybrid on a modern Angular version.', 'playbooks/angularjs-to-angular.md');
if (profile.angularVersionsMismatch?.length) rule('before hop 1', `Align mixed @angular/* majors (${profile.angularVersionsMismatch.map(([n, m]) => `${n}@${m}`).join(', ')}) to ${from} first.`, 'npm peerDependencies');
if ((eco.lint.tslint || eco.lint.tslintJson)) {
  const at = Math.max(from || 12, 12);
  rule(`on v${at}${from >= 12 ? ' (before hop 1)' : ' (right after reaching v12)'}`, 'Convert TSLint to angular-eslint with `ng add @angular-eslint/schematics` then `ng g @angular-eslint/schematics:convert-tslint-to-eslint <project>`; remove tslint and codelyzer. One commit.', '@angular-eslint/schematics collection.json (12.x–22.x ship convert-tslint-to-eslint)');
}
if (bf.protractor) rule('before hop to v19', 'Replace Protractor: the CLI removed the Protractor builder in 19.0.0.', 'angular-cli CHANGELOG 19.0.0');
if ((profile.findings.materialLegacyImports || []).length || (eco.material && eco.material.major && eco.material.major < 15 && to >= 17)) rule('on v15 or v16 (before hop to v17)', 'Move legacy Material components to MDC: `ng generate @angular/material:mdc-migration` (v15–v17), then fix styles and tests. @angular/material/legacy-* exists only in 15.x and 16.x.', '@angular/material collection.json and package exports 15.2.9 / 16.2.14 / 17.0.0');
if ((eco.ssr.universal || []).length && to >= 17) rule('hop v16→v17', '@nguniversal/* is replaced by @angular/ssr by the CLI migrations replace-nguniversal-builders / replace-nguniversal-engines; verify server.ts by hand.', '@schematics/angular 17 migration-collection.json');
if (from && from <= 15 && to >= 16) rule('before hop to v16', 'Every dependency must ship Ivy (partial) code: ngcc is removed in 16.0.0.', 'angular CHANGELOG 16.0.0');
if (profile.tooling.rxjs) {
  const rx = profile.tooling.rxjs?.installed || profile.tooling.rxjs?.declared;
  if (rx && /^\D*6\./.test(rx) && to >= 12) rule('any hop on v12.2+ (optional, own commit)', 'RxJS 6 → 7 can be a separate step: every Angular from 12.2 to 22 accepts ^6.5.3 || ^7.4.0. Do it after the core hop is green, not during it.', 'angular.dev/reference/versions');
}
if ((bf.browserWebpack || bf.browserEsbuild) && to >= 17) rule('after reaching the target (opt-in)', 'Move to the application builder with `ng update @angular/cli --name use-application-builder --migrate-only` as its own step and gate. Custom webpack builders need a plan first (references/ecosystem/build-system.md).', '@schematics/angular migration-collection.json');
if (eco.flexLayout) rule('before the hop where its peer range stops matching', '@angular/flex-layout has no new majors: plan its replacement (CSS flex/grid or another library).', 'npm @angular/flex-layout');
if (profile.workspace.type === 'nx') rule('every hop', 'Use nx migrate, not ng update. Pick the Nx version from the hop file Nx row; review migrations.json before --run-migrations.', 'nx.dev docs');
if ((profile.workspace.publishableLibs || []).length) rule('every hop', 'Shared libraries first, then apps; widen peerDependencies; never change public API without approval; do not publish.', 'playbooks/library-author.md');
if (eco.federation && (eco.federation.moduleFederation || eco.federation.nativeFederation || (eco.federation.configs || []).length)) rule('before hop 1', 'Federation fleet: list host and every remote, pin shared singleton versions across all of them, upgrade libraries → remotes → host, and validate the host with all remotes together each hop.', 'playbooks/micro-frontends.md');

// ---------------------------------------------------------------- per hop

const nodeNow = process.versions.node;
const md = [];
md.push(`# Migration plan: Angular ${from ?? 'AngularJS'} → ${to}`);
md.push('');
md.push(`Generated ${nowIso()} by plan.mjs from .migration/profile.json and the skill data (versions.json ${versions.generatedAt?.slice(0, 10)}, update guide ${guide.source?.commit?.sha?.slice(0, 8) || 'n/a'}).`);
md.push('');
md.push('**Status: waiting for approval.** Nothing has been changed yet.');
md.push('');
md.push('## Summary');
md.push('');
md.push(`- Project: ${profile.packageName || path.basename(root)} (${profile.workspace.type}, ${profile.workspace.projects.length} project(s), ${pm})`);
md.push(`- Start: ${from ? `Angular ${from} (${profile.angular.core?.installed || profile.angular.core?.declared})` : 'AngularJS only'}${profile.start.angularjs ? ' + AngularJS' : ''}`);
md.push(`- Target: Angular ${to} (latest ${versions.majors[to]?.latest})`);
md.push(`- Hops: ${hops.length} (${hops.map((h) => h.id).join(', ') || 'none'})`);
md.push(`- Risk: ${profile.risk.score} (${profile.risk.level}); playbook: ${profile.suggestedPlaybook}`);
md.push(`- Branch: migration/angular-v${from ?? 'js'}-to-v${to}; tag per green hop: migration/vN-green`);
md.push('');
md.push('## Cross-hop rules that apply to this project');
md.push('');
if (!rules.length) md.push('- None beyond the standard per-hop loop.');
for (const r of rules) md.push(`- **${r.when}:** ${r.text} _(source: ${r.source})_`);
md.push('');
md.push('## Hops');

const stateHops = [];
for (const h of hops) {
  const hop = hopsData.hops[h.id];
  if (!hop) fail(`data/hops.json has no ${h.id}. Run refresh-data.mjs.`);
  const g = hop.generated;
  const req = g.requirements;
  const nodeOk = req.node ? satisfies(nodeNow, req.node) : null;
  const clFile = path.join(root, '.migration', 'checklists', `hop-${h.to}.json`);
  const cl = buildChecklist(hop, profile, guide, readJson(clFile, null));
  writeJson(clFile, cl);
  const sum = summarize(cl);
  stateHops.push({ id: h.id, from: h.from, to: h.to, status: 'pending' });

  md.push('');
  md.push(`### ${h.id}`);
  md.push('');
  md.push(`Hop file: \`references/hops/${h.id}.md\``);
  md.push('');
  md.push(`- Node: needs \`${req.node}\` — current ${nodeNow} ${nodeOk ? 'OK' : '**switch needed** (ask first; for example `nvm use <version>`, `fnm use <version>` or `volta pin node@<version>`)'}`);
  md.push(`- TypeScript: \`${req.typescript}\` (do not take typescript@latest)`);
  md.push(`- RxJS \`${req.rxjs}\`, zone.js \`${req.zonejs}\``);
  md.push('- Commands, in order:');
  let n = 1;
  if (profile.workspace.type === 'nx') {
    const nxRow = (g.nx || [])[g.nx.length - 1];
    md.push(`  ${n++}. \`${pmx} nx migrate <nx version in range ${nxRow ? nxRow.nxRange : 'see hop file'}>\`, review package.json and migrations.json, install, then \`${pmx} nx migrate --run-migrations --create-commits\``);
  } else {
    for (const c of g.commands.filter((c) => !c.when || (c.when === 'material' && (eco.material || eco.cdk)))) md.push(`  ${n++}. \`${c.kind === 'install' ? c.command.replace('<pm add>', pm === 'npm' ? 'npm install' : pm === 'yarn' ? 'yarn add' : `${pm} add`) : `${pmx} ${c.command}`}\``);
  }
  if (eco.ngrx?.length && h.to >= 6) md.push(`  ${n++}. \`${pmx} ng update @ngrx/store@${h.to}\` (when ${h.to}.x is published; latest known ${g.targetVersions.ngrxStore || 'none'})`);
  if (eco.lint.angularEslint?.length && h.to >= 12) md.push(`  ${n++}. \`${pmx} ng update @angular-eslint/schematics@${h.to}\``);
  md.push(`  ${n++}. Other dependencies from deps-check.json that must move for v${h.to}`);
  md.push(`  ${n++}. Manual items, gate (\`verify.mjs --hop ${h.to}\`), coverage (\`coverage.mjs --hop ${h.to}\`), commit, tag \`migration/v${h.to}-green\``);
  const migs = Object.entries(g.automaticMigrations).flatMap(([p, l]) => l.map((m) => `${m.name}${m.optional ? ' (optional)' : ''}`));
  md.push(`- Automatic migrations: ${migs.length ? migs.map((x) => `\`${x}\``).join(', ') : 'none'}`);
  md.push(`- Checklist: ${sum.total} items, ${sum.na} already n/a by project conditions, ${sum.open} to resolve (\`.migration/checklists/hop-${h.to}.json\`)`);
  const proj = cl.items.filter((i) => i.source === 'skill' && i.key !== 'skill:node-typescript' && i.key !== 'skill:angular-packages-aligned');
  if (proj.length) { md.push('- Project-specific items:'); for (const i of proj) md.push(`  - ${i.text}`); }
  const risks = [...(hop.curated?.risks || [])];
  if (risks.length) md.push(`- Known risks: ${risks.join('; ')}`);
}

md.push('');
md.push('## Third-party packages');
md.push('');
const depsCheck = readJson(path.join(root, '.migration', 'deps-check.json'), null);
if (depsCheck) {
  const blockers = depsCheck.packages.filter((p) => p.blockedAt);
  md.push(`From deps-check.json (${depsCheck.generatedAt}): ${depsCheck.packages.length} packages checked, ${blockers.length} with no compatible version for some hop.`);
  for (const b of blockers) md.push(`- **${b.name}**: no published version supports Angular ${b.blockedAt} → stop and ask at that hop (replace, fork, or wait).`);
} else if (!hops.length) md.push('No hops, so nothing to check.');
else md.push(`Not checked yet. Run \`node <skill>/scripts/deps-check.mjs --to ${to}\`, then plan.mjs again.`);
md.push('');
md.push('## Not in this plan');
md.push('');
md.push('- Modernization (standalone, signals, control flow, inject(), zoneless) is a separate, opt-in phase after the target is green.');
md.push('- Pushing, opening pull requests and publishing packages happen only when the user asks.');

const tpl = readText(path.join(SKILL_ROOT, 'templates', 'MIGRATION_PLAN.md'));
const out = tpl.includes('{{PLAN}}') ? tpl.replace('{{PLAN}}', md.join('\n')) : md.join('\n');
fs.writeFileSync(path.join(root, '.migration', 'MIGRATION_PLAN.md'), out + '\n');

const prevHops = state.hops || [];
const mergedHops = [
  ...prevHops.filter((p) => p.status === 'green' && !stateHops.some((h) => h.id === p.id)),
  ...stateHops.map((h) => ({ ...h, status: prevHops.find((p) => p.id === h.id)?.status || h.status })),
];
saveState(root, {
  phase: 'planned', planApproved: false, from: state.from != null && from != null ? Math.min(state.from, from) : from, to, playbook: profile.suggestedPlaybook,
  branch: state.branch || `migration/angular-v${from ?? 'js'}-to-v${to}`, hops: mergedHops,
  currentHop: mergedHops.find((h) => h.status !== 'green')?.id || null,
});
appendLog(root, `plan: ${from ?? 'AngularJS'} → ${to}, ${hops.length} hops, ${rules.length} cross-hop rules; waiting for approval`);
console.log(`Plan: ${from ?? 'AngularJS'} → ${to}, ${hops.length} hop(s): ${hops.map((h) => h.id).join(', ')}`);
for (const r of rules) console.log(`  rule [${r.when}] ${r.text.slice(0, 140)}`);
console.log('Wrote .migration/MIGRATION_PLAN.md and .migration/checklists/. Show the plan and wait for approval.');

