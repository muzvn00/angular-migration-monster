#!/usr/bin/env node
// Builds .migration/MIGRATION_PLAN.md and the hop list in .migration/state.json
// from .migration/profile.json and the skill's data files. Read-only for project code.

import fs from 'node:fs';
import path from 'node:path';
import {
  patchedPackages, walk, parseArgs, printHelpAndExit, fail, readJson, readText, writeJson, exists, findProjectRoot, loadData,
  hopPath, satisfies, saveState, appendLog, loadState, SKILL_ROOT, nowIso, declaredDeps, cliFindsRunner, minVersionOf, parseVersion,
} from './lib/common.mjs';
import { buildChecklist, summarize } from './lib/checklist.mjs';
import { commandNames } from './lib/peers.mjs';
import { peerMismatches } from './lib/gates.mjs';
import { scanProject } from './lib/known-issues.mjs';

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
if ((bf.browserWebpack || bf.browserEsbuild) && to >= 17) rule('after reaching the target (opt-in)', `Move to the application builder with \`${profile.workspace.type === 'nx' ? 'nx g @nx/angular:convert-to-application-executor' : 'ng update @angular/cli --name use-application-builder --migrate-only'}\` as its own step and gate. Custom webpack builders need a plan first (references/ecosystem/build-system.md).`, '@schematics/angular migration-collection.json');
if (eco.flexLayout) rule('before the hop where its peer range stops matching', '@angular/flex-layout has no new majors: plan its replacement (CSS flex/grid or another library).', 'npm @angular/flex-layout');
if (profile.workspace.type === 'nx') rule('every hop', 'Use nx migrate, not ng update. Pick the Nx version from the hop file Nx row; review migrations.json before --run-migrations.', 'nx.dev docs');
if ((profile.workspace.publishableLibs || []).length) rule('every hop', 'Shared libraries first, then apps; widen peerDependencies; never change public API without approval; do not publish.', 'playbooks/library-author.md');
if (eco.federation && (eco.federation.moduleFederation || eco.federation.nativeFederation || (eco.federation.configs || []).length)) rule('before hop 1', 'Federation fleet: list host and every remote, pin shared singleton versions across all of them, upgrade libraries → remotes → host, and validate the host with all remotes together each hop.', 'playbooks/micro-frontends.md');

// ---------------------------------------------------------------- packages that move in a hop

const depsCheck = readJson(path.join(root, '.migration', 'deps-check.json'), null);
const declaredRanges = declaredDeps(root);
const declared = Object.keys(declaredRanges);

const usesMaterial = !!(eco.material || eco.cdk);

/** What deps-check.json says about a hop. Without it: the families known to follow Angular's major. */
function movesFor(to, hasNgrx) {
  const rows = (depsCheck?.packages || []).filter((p) => p.perTarget?.[to]).map((p) => ({ name: p.name, followsAngular: p.followsAngular, blockedAt: p.blockedAt, ...p.perTarget[to] }));
  // The NgRx packages need each other's version: when one has to move with core, all of them do.
  const ngrx = rows.filter((r) => /^@ngrx\//.test(r.name));
  if (ngrx.some((r) => r.move === 'with')) for (const r of ngrx) if (r.move === 'after' || r.move === 'material') r.move = 'with';
  const on = (move) => rows.filter((r) => r.move === move);
  // A blocked package is listed once: what happens after it is the user's decision.
  if (depsCheck) return { checked: true, before: on('before'), core: on('with'), material: usesMaterial ? on('material') : [], after: [...(usesMaterial ? [] : on('material')), ...on('after')], blocked: on('blocked').filter((r) => r.blockedAt === to), kept: on('blocked').filter((r) => r.blockedAt < to), replaced: on('replaced').filter((r) => depsCheck.packages.find((p) => p.name === r.name).perTarget[to - 1]?.move !== 'replaced') };
  const family = (re) => declared.filter((n) => re.test(n)).map((name) => ({ name, followsAngular: true }));
  return { checked: false, before: [], core: to >= 12 ? family(/^(@angular-eslint\/|angular-eslint$)/) : [], material: [], after: to >= 6 && hasNgrx ? family(/^@ngrx\//) : [], blocked: [], kept: [], replaced: [] };
}
/** Peers of the new version that the project does not meet, without members of its own family. */
const needsOf = (r) => Object.entries(r.needs || {}).filter(([n]) => n.split('/')[0] !== r.name.split('/')[0]);
const needsText = (r) => (needsOf(r).length ? ` (also needs ${needsOf(r).map(([n, v]) => `${n} \`${v}\``).join(', ')})` : '');
const problems = hops.length ? scanProject(root, { hops: hops.map((h) => h.to) }) : [];

// The CLI in use at the start. Later hops start from the newest patch of the major before.
const cliNow = profile.angular?.cli?.installed || minVersionOf(profile.angular?.cli?.declared);
let namedCli = false;
/** `ng update`, or the form of the official guide for a CLI that would download the newest CLI instead. */
function ngUpdate(command, to, usesCliOf) {
  const version = usesCliOf === from ? cliNow : versions.majors[usesCliOf]?.cli || `${usesCliOf}.99.0`;
  if (cliFindsRunner(version)) return `${pmx} ${command}`;
  namedCli = true;
  return `NG_DISABLE_VERSION_CHECK=1 npx @angular/cli@${to} ${command.replace(/^ng /, '')}`;
}

/** Source files that import a package, for the blocked ones. */
const blockedNames = (depsCheck?.packages || []).filter((p) => p.blockedAt).map((p) => p.name);
const importers = Object.fromEntries(blockedNames.map((n) => [n, 0]));
if (blockedNames.length) for (const f of walk(root, ['.ts'])) {
  const text = readText(f, '');
  for (const n of blockedNames) if (text.includes(`'${n}'`) || text.includes(`"${n}"`) || text.includes(`'${n}/`) || text.includes(`"${n}/`)) importers[n]++;
}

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
// npm 6 never enforced peer ranges; the first hop on Node 16+ brings an npm that does.
if (pm === 'npm' && readJson(path.join(root, 'package-lock.json'), {}).lockfileVersion === 1) {
  const conflicts = (peerMismatches(root, { all: true }) || []).filter((p) => !/^@angular/.test(p.peer));
  md.push('## Leaving npm 6');
  md.push('');
  md.push('The lockfile comes from npm 6. Node.js 16 and later bring npm 7+, which refuses an install with a wrong peer range. Do this in its own commit before the first hop that needs Node.js 16, and tell the user the lockfile format changes.');
  for (const p of conflicts.slice(0, 20)) md.push(`- \`${p.name}@${p.version}\` needs \`${p.peer}\` \`${p.range}\`, installed is ${p.installed}: update one of the two`);
  if (!conflicts.length) md.push('- No conflict found between the packages in package.json');
  md.push('- Check with the new npm: `npm install --package-lock-only`. Fix what it names, one package at a time; do not use --legacy-peer-deps');
  md.push('');
}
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
  const moves = movesFor(h.to, !!g.targetVersions.ngrxStore);
  for (const r of moves.blocked) md.push(`  - **Blocked: ${r.name}** has no version for Angular ${h.to}${r.later ? `; Angular ${r.later} is supported again` : ''}. ${r.bridged ? `\`ng update\` lets the version in use pass this hop, so it can stay if the user agrees and the gate passes.` : `${r.outside ? `The version in use does not declare support for Angular ${h.from} either, and the project runs with it today. ` : ''}Imported in ${importers[r.name]} file(s). Stop and ask before this hop: replace it, remove it, or keep it untested.`}`);
  for (const r of [...moves.blocked, ...moves.kept].filter((x) => x.viewEngine && h.to === Math.max(16, x.blockedAt))) md.push(`  - **${r.name} cannot be kept from here on:** the installed version has View Engine code only, and v16 has no ngcc to convert it. Its modules stop the build, and its services fail only when they are used. Before this hop replace it with another library or with code of the project (imported in ${importers[r.name]} file(s))`);
  const ivyMoves = [...moves.before, ...moves.core, ...moves.material, ...moves.after].filter((r) => r.viewEngine);
  if (ivyMoves.length) md.push(`  - View Engine only as installed, so they have to move even though their peer range allows Angular ${h.to}: ${ivyMoves.map((r) => `\`${r.name}\``).join(', ')}`);
  // A package kept in an earlier hop stops ng update again in every later one.
  const keepable = [...moves.blocked.filter((r) => !r.bridged), ...moves.kept].filter((r) => !r.viewEngine);
  const forced = keepable.map((r) => `\`${r.name}\``);
  const isNx = profile.workspace.type === 'nx';
  if (forced.length && isNx && pm !== 'npm') md.push(`  - If the user keeps ${forced.join(', ')}, ${pm} installs it with a peer warning at most. Log it as an exception and test every screen that uses it`);
  else if (forced.length && h.to >= 6) md.push(`  - Only if the user keeps ${forced.join(', ')}: ${isNx ? 'use the overrides below' : 'add \`--force\` to the \`ng update\` commands of this hop'}, log it as an exception, and test every screen that uses it${isNx ? '' : '. \`--force\` silences every peer check, so compare the other packages with the list above'}`);
  const moving = new Set([...moves.before, ...moves.core, ...moves.material, ...moves.after].map((r) => r.name));
  for (const p of patchedPackages(root).filter((x) => /^@(angular|angular-devkit)\//.test(x.name) || moving.has(x.name))) md.push(`  - **Patched: ${p.name}@${p.version}** (\`${p.file}\`) changes version in this hop, so the patch no longer applies and stops the install in the middle of the update. Before the commands: read what it changes, tell the user, and move the file out of the patches folder in its own commit. After them: check whether the new version still needs it, and write it again for that version if so`);
  if (forced.length && pm === 'npm') {
    // npm 7+ refuses every later `npm install` and `npm ci`; an override lets only the kept packages through.
    const overrides = {};
    for (const r of keepable) {
      const all = Object.keys(readJson(path.join(root, 'node_modules', ...r.name.split('/'), 'package.json'), {}).peerDependencies || { '@angular/core': '' });
      // An override reaches everything below the package. With the CLI as a peer, one for rxjs would replace the CLI's own RxJS 7.
      const cli = all.some((x) => /^@angular\/cli$|^@angular-devkit\//.test(x));
      const peers = all.filter((x) => declared.includes(x) && !(cli && x === 'rxjs'));
      overrides[r.name] = Object.fromEntries(peers.map((x) => [x, `$${x}`]));
    }
    md.push(`  - Kept packages also stop \`npm install\` and \`npm ci\` on npm 7+. Let only them through, in package.json before the commands: \`"overrides": ${JSON.stringify(overrides)}\``);
  }
  for (const r of moves.replaced) md.push(`  - \`${r.name}\` has no version for Angular ${h.to}: ${r.note}. Once nothing uses it, uninstall it in its own commit. Left in, it stops \`ng update\` now or in the next hop, and the gate`);
  if (h.to === 17 && eco.material && ((profile.findings.materialLegacyImports || []).length || eco.material.major < 15)) md.push(`  ${n++}. Before the hop, own commit and gate: no import from \`@angular/material/legacy-*\` may remain. Run \`${pmx} ${isNx ? 'nx g' : 'ng generate'} @angular/material:mdc-migration\` on v16, for all components, correct what it leaves (often \`legacy-*/testing\` imports in specs), then fix styles and tests and let the user look at the screens. Otherwise \`ng update @angular/material@17\` puts Material back to 16 and still ends as a success`);
  const eslintNow = declared.some((x) => /^(@angular-eslint\/|angular-eslint$)/.test(x)) ? parseVersion(minVersionOf(declaredRanges.eslint))?.major : null;
  if (h.to === 17 && eslintNow && eslintNow < 8) md.push(`  ${n++}. Before the hop, own commit and lint gate: move ESLint ${eslintNow} to 8.57 and typescript-eslint to 7. angular-eslint 17 still accepts ESLint 7 in its peer range but cannot load with it (references/ecosystem/linting.md)`);
  if (h.to === 22 && eslintNow && eslintNow < 9) md.push(`  ${n++}. Before the hop, own commit and lint gate: move ESLint ${from < 17 ? Math.max(eslintNow, 8) : eslintNow} to 9, which angular-eslint 22 requires (references/ecosystem/linting.md)`);
  for (const r of moves.before) md.push(`  ${n++}. Before the hop, own commit: \`${r.name}@${r.version}\`, which accepts both majors${needsText(r)}`);
  const specs = (rows) => commandNames(rows.map((r) => r.name)).map((name) => { const r = rows.find((x) => x.name === name); return { ...r, spec: `${name}@${!r.version || (r.followsAngular && minVersionOf(r.version)?.startsWith(`${h.to}.`)) ? h.to : r.version}` }; });
  const quoted = (rows) => specs(rows).map((x) => `\`${x.spec}\``).join(', ');
  if (profile.workspace.type === 'nx') {
    const nxRow = (g.nx || [])[g.nx.length - 1];
    const nxPick = depsCheck?.nx?.perTarget?.[h.to];
    const plugin = depsCheck?.nx ? depsCheck.nx.plugin : declared.find((x) => /^@(nx|nrwl)\/angular$/.test(x));
    const run = `review package.json and migrations.json, \`${pm} install\`, then \`${pmx} nx migrate --run-migrations --create-commits\``;
    if (nxPick && !nxPick.stay) {
      for (const v of nxPick.via) md.push(`  ${n++}. Nx moves one major at a time: \`${pmx} nx migrate ${v}\`, ${run}. Keep Angular ${h.from} in package.json`);
      md.push(`  ${n++}. \`${pmx} nx migrate ${nxPick.version}\`, ${run}`);
    }
    if (nxPick && (nxPick.stay || !plugin)) {
      const parts = [['core', `@angular/core@${h.to}`], ['cli', `@angular/cli@${h.to}`], ...(usesMaterial ? [['material', `${eco.material ? '@angular/material' : '@angular/cdk'}@${h.to}`]] : [])];
      md.push(`  ${n++}. ${nxPick.stay ? `Nx ${nxPick.version} already supports Angular ${h.to}. ` : ''}Move Angular itself, one package group at a time and without installing in between: ${parts.map(([f, spec]) => `\`${pmx} nx migrate ${spec}\`, rename migrations.json to \`migrations.${f}.json\``).join('; ')}. A group without migrations writes no file`);
      md.push(`  ${n++}. Set \`typescript\` to \`${req.typescript}\` and \`zone.js\` to \`${req.zonejs}\` in package.json (nx migrate leaves them alone here), then \`${pm} install\` once and commit`);
      md.push(`  ${n++}. For each file, in that order: \`${pmx} nx migrate --run-migrations=migrations.<group>.json --create-commits\`, then delete the file`);
    } else if (nxPick) md.push(`  - Before installing, check that \`@angular/core\` in package.json is ${h.to}.x. If Nx left it behind, add \`${pmx} nx migrate @angular/core@${h.to}\``);
    if (!nxPick) md.push(`  ${n++}. \`${pmx} nx migrate <nx version in range ${nxRow ? nxRow.nxRange : 'see hop file'}>\`, review package.json and migrations.json, install, then \`${pmx} nx migrate --run-migrations --create-commits\``);
    const optional = Object.values(g.automaticMigrations || {}).flat().filter((m) => m.optional).map((m) => `\`${m.name}\``);
    if (optional.length) md.push(`  - \`nx migrate\` does not ask about optional migrations. Unless the user approved them, delete these from migrations.json before running it: ${[...new Set(optional)].join(', ')}`);
    const own = [...moves.before, ...moves.core, ...moves.material, ...moves.after].filter((r) => r.migrationsFrom && !/^@(ngrx|angular)\//.test(r.name));
    if (own.length) md.push(`  - These ship their own migrations, which \`nx migrate\` collects only for packages it knows. If a package has no entry in migrations.json, run its command after the step above, then \`${pmx} nx migrate --run-migrations --create-commits\`: ${own.map((r) => `\`${pmx} nx migrate ${r.name}@${r.version} --from="${r.name}@${r.migrationsFrom}"\``).join(', ')}`);
    const strict = [...moves.core, ...moves.material, ...moves.after];
    const exact = strict.filter((r) => r.version).map((r) => `\`${r.name}@${r.version}\``);
    md.push(`  - Before the install, set in package.json what \`nx migrate\` left behind (it only knows its own packages, and yarn or pnpm install a wrong version without stopping): ${[...(exact.length ? exact : strict.length ? [quoted(strict)] : []), `\`zone.js@${req.zonejs}\``, `\`typescript@${req.typescript}\``].join(', ')}. For a range, pick one version inside it and leave a version that already fits`);
  } else {
    const materialPackage = eco.material ? '@angular/material' : '@angular/cdk';
    // One command when a package needs the new CLI and the new Material at the same time.
    const merge = usesMaterial && moves.core.some((r) => r.needsMaterial);
    const withMaterial = specs(moves.material).map((x) => x.spec);
    const withCore = [...specs(moves.core).map((x) => x.spec), ...(merge ? [`${materialPackage}@${h.to}`, ...withMaterial] : [])];
    const append = (command, after, list) => (list.length ? command.replace(after, (x) => `${x} ${list.join(' ')}`) : command);
    // CLI 6 first turns .angular-cli.json into angular.json, alone, as the official guide does.
    const list = h.to === 6 ? [{ kind: 'ng-update', command: 'ng update @angular/cli@6' }, ...g.commands.map((c) => (c.when ? c : { ...c, command: c.command.replace(' @angular/cli@6', '') }))] : g.commands;
    const commands = list.filter((c) => !c.when || (c.when === 'material' && usesMaterial && !merge)).map((c) => ({
      ...c,
      command: c.when === 'material' ? append(c.command.replace('@angular/material@', `${materialPackage}@`), /@angular\/(material|cdk)@\S+/, withMaterial)
        : append(c.command, c.kind === 'install' ? /$/ : h.to === 6 ? /@angular\/core@\S+/ : /@angular\/cli@\S+/, /@angular\/core@/.test(c.command) || c.kind === 'install' ? withCore : []),
    }));
    for (const c of commands) md.push(`  ${n++}. \`${c.kind === 'install' ? c.command.replace('<pm add>', pm === 'npm' ? 'npm install' : pm === 'yarn' ? 'yarn add' : `${pm} add`) : ngUpdate(c.command, h.to, c.when ? h.to : h.from)}\``);
  }
  if (profile.workspace.type !== 'nx') {
    for (const r of specs(moves.after)) md.push(`  ${n++}. \`${h.to >= 6 ? ngUpdate(`ng update ${r.spec}${h.to >= 9 ? ' --create-commits' : ''}`, h.to, h.to) : r.spec}\`${r.openEnded ? ' (open-ended peer range: test it)' : ''}`);
    if (moves.core.length + moves.material.length) md.push('  - Keep the packages listed with core or Material in that same command: `ng update` stops on their peer range otherwise');
  }
  for (const r of [...moves.core, ...moves.material, ...moves.after].filter((x) => needsOf(x).length)) md.push(`  - \`${r.name}@${r.version}\`${needsText(r)}`);
  if (eco.ngrx?.length && h.to >= 6 && !g.targetVersions.ngrxStore) md.push(`  - NgRx ${h.to} was not published when the skill data was built: check npm, and stop and ask if it is missing`);
  if (!moves.checked) md.push(`  ${n++}. Other packages that must move for v${h.to}: unknown until deps-check.mjs runs`);
  if (h.to >= 6) md.push(`  ${n++}. \`${pm} install\`, commit the lockfile if it changed: a migration can add packages without installing them${isNx ? '. Delete `migrations.json`, so that the next hop cannot run it again' : ''}`);
  md.push(`  ${n++}. Manual items, gate (\`verify.mjs --hop ${h.to}\`), coverage (\`coverage.mjs --hop ${h.to}\`), commit, tag \`migration/v${h.to}-green\``);
  const migs = Object.entries(g.automaticMigrations).flatMap(([p, l]) => l.map((m) => `${m.name}${m.optional ? ' (optional)' : ''}`));
  md.push(`- Automatic migrations: ${migs.length ? migs.map((x) => `\`${x}\``).join(', ') : 'none'}`);
  md.push(`- Checklist: ${sum.total} items, ${sum.na} already n/a by project conditions, ${sum.open} to resolve (\`.migration/checklists/hop-${h.to}.json\`)`);
  const proj = cl.items.filter((i) => i.source === 'skill' && i.key !== 'skill:node-typescript' && i.key !== 'skill:angular-packages-aligned');
  if (proj.length) { md.push('- Project-specific items:'); for (const i of proj) md.push(`  - ${i.text}`); }
  const risks = [...(hop.curated?.risks || [])];
  // Listed at the first hop where it can happen.
  const known = problems.filter((p) => p.hops[0] === h.to);
  if (known.length) { md.push('- Known problems this project may meet (details: `diagnose.mjs --scan --hop ' + h.to + '`):'); for (const p of known) md.push(`  - ${p.issue.title} [${p.issue.id}]: ${p.files.slice(0, 2).join(', ')}${p.count > 2 ? ` and ${p.count - 2} more` : ''}`); }
  if (risks.length) md.push(`- Known risks: ${risks.join('; ')}`);
}

md.push('');
if (namedCli) { md.push('Commands that start with `NG_DISABLE_VERSION_CHECK=1`: this CLI version would download the newest CLI, which refuses the Node.js version of the hop. In PowerShell run `$env:NG_DISABLE_VERSION_CHECK=1` first, then the rest of the line.'); md.push(''); }
md.push('## Third-party packages');
md.push('');
if (depsCheck) {
  const blockers = depsCheck.packages.filter((p) => p.blockedAt);
  md.push(`From deps-check.json (${depsCheck.generatedAt}): ${depsCheck.packages.length} packages checked, ${blockers.length} with no compatible version for some hop.`);
  const open = depsCheck.packages.filter((p) => p.perTarget?.[to]?.newer).map((p) => `\`${p.name}@${p.current}\` (newest for v${to}: ${p.perTarget[to].newer})`);
  if (open.length) md.push(`- Accept every later Angular by an open range (\`>=\`), which proves nothing: old builds import names that Angular removed since, and the build fails in the hop that removed them. Update them in the last hop that both versions support, or when the build or a test names them: ${open.join(', ')}`);
  const unknown = depsCheck.packages.filter((p) => Object.values(p.perTarget || {}).some((t) => t.move === 'unknown')).map((p) => `\`${p.name}@${p.current}\` (latest ${p.latest})`);
  if (unknown.length) md.push(`- Declare no Angular range, so nothing stops the update and nothing proves they work. Test them: ${unknown.join(', ')}`);
  if (depsCheck.external?.length) md.push(`- Not from the npm registry, check by hand: ${depsCheck.external.map((e) => `\`${e.name}\` (${e.declared})`).join(', ')}`);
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

