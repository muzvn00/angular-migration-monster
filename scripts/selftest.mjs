#!/usr/bin/env node
// Offline self-test for maintainers: semver subset, test-count parsing, SSR HTML analysis,
// data file consistency, known failures, where packages move in a hop, that every static fixture can be detected and planned, and that the gate
// refuses to go green when it should. Runs in temporary copies; installs nothing. Needs git. Exit 0 when all checks pass.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { satisfies, minVersionOf, hopPath, readJson, writeJson, SKILL_ROOT, run, walk } from './lib/common.mjs';
import { parseFailures, newFailures, parseTestCounts, analyseSsrHtml, planChecks, retryHeapMb, peerMismatches, loadGateConfig, runChecks, scanDiff } from './lib/gates.mjs';
import { cliFindsRunner, patchedPackages, isViewEngineOnly } from './lib/common.mjs';
import { planMoves, commandNames, pickNx, missingFromRelease } from './lib/peers.mjs';
import { loadIssues, matchText, scanProject, encodingProblem } from './lib/known-issues.mjs';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.log(`FAIL ${msg}`); } else console.log(`ok   ${msg}`); };

// semver
ok(satisfies('22.3.4', '^22.0.0 || ^23.0.0'), 'caret or');
ok(!satisfies('24.1.0', '^22.22.3 || ^24.15.0 || ^26.0.0'), 'node 24.1 below ^24.15');
ok(satisfies('24.22.1', '^22.22.3 || ^24.15.0 || ^26.0.0'), 'node 24.22 ok');
ok(satisfies('5.9.3', '>=5.9.0 <6.0.0') && !satisfies('6.0.1', '>=5.9.0 <6.0.0'), 'ts range');
ok(satisfies('6.0.2', '>=6.0 <6.1'), 'short range');
ok(satisfies('0.15.1', '~0.15.0 || ~0.16.0') && !satisfies('0.14.9', '~0.15.0'), 'tilde zero');
ok(satisfies('22.1.0', '>=14.0.0'), 'open ended');
ok(satisfies('22.0.0', '22.x.x') && !satisfies('21.9.0', '22.x'), 'x ranges');
ok(!satisfies('22.0.0-next.1', '^22.0.0'), 'prerelease excluded');
ok(minVersionOf('~15.2.0') === '15.2.0' && minVersionOf('^16') === '16.0.0', 'minVersionOf');
ok(hopPath(2, 5).map((h) => h.id).join() === 'v2-to-v4,v4-to-v5', 'no Angular 3');

// the entry file follows the Agent Skills specification (agentskills.io), which every supported agent reads
{
  const head = fs.readFileSync(path.join(SKILL_ROOT, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n/)?.[1] || '';
  const field = Object.fromEntries(head.split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(field.name) && field.name.length <= 64, 'skill name is valid for every agent');
  ok(field.description?.length > 0 && field.description.length <= 1024 && field.compatibility?.length <= 500, 'skill description and compatibility are within the limits');
  ok(Object.keys(field).every((k) => ['name', 'description', 'license', 'compatibility', 'metadata'].includes(k)), 'no field that only one agent knows');
  ok([field.description, field.compatibility].every((v) => !/: | #/.test(v)), 'plain YAML values need no quotes');
}

// a skill installed inside the project is not part of the project
{
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'amm-walk-'));
  for (const f of ['src/a.ts', '.agents/skills/s/SKILL.md', '.agents/skills/s/evals/b.ts', 'tools/c.ts']) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
    fs.writeFileSync(path.join(d, f), '');
  }
  ok(walk(d, ['.ts']).map((f) => path.basename(f)).sort().join() === 'a.ts,c.ts', 'sample apps of an installed skill are not scanned');
  fs.rmSync(d, { recursive: true, force: true });
}

// parsers
ok(parseTestCounts('Chrome: Executed 42 of 44 (1 FAILED) (skipped 2)')?.passed === 41, 'karma counts');
ok(parseTestCounts('Executed 148 of 148\u001b[31m (1 FAILED)\u001b[39m (9 secs)')?.failed === 1, 'colored karma counts');
ok(parseTestCounts('Tests:       1 failed, 2 skipped, 40 passed, 43 total')?.total === 43, 'jest counts');
ok(parseTestCounts(' Tests  2 failed | 40 passed | 1 skipped (43)')?.passed === 40, 'vitest counts');
ok(parseTestCounts('Tests: 1 failed, 39 passed, 40 total\nTests: 5 passed, 5 total')?.passed === 44, 'several jest summaries are added up');
ok(analyseSsrHtml('<my-shell ng-version="12.2.0"><h1>Hi</h1></my-shell>').rendered, 'ssr rendered before ng-server-context, any selector');
ok(!analyseSsrHtml('<app-root>Loading...</app-root>').rendered, 'loading placeholder is not server rendering');
ok(analyseSsrHtml('<app-root ng-server-context="ssr"><h1>Hi</h1></app-root>').rendered, 'ssr rendered');
ok(!analyseSsrHtml('<html><body><app-root></app-root></body></html>').rendered, 'csr fallback detected');

// data
const versions = readJson(path.join(SKILL_ROOT, 'data', 'versions.json'));
const hops = readJson(path.join(SKILL_ROOT, 'data', 'hops.json')).hops;
const guide = readJson(path.join(SKILL_ROOT, 'data', 'update-guide.json'));
ok(guide.steps.length > 300, `update guide has ${guide.steps.length} steps`);
ok(Object.keys(hops).length === hopPath(2, versions.latestMajor).length, 'one hop per major pair');
for (const [id, h] of Object.entries(hops)) {
  ok(fs.existsSync(path.join(SKILL_ROOT, 'references', 'hops', `${id}.md`)), `hop file ${id}.md exists`);
  if (h.to >= 9) ok(!!h.generated.requirements.node && !!h.generated.requirements.typescript, `${id} has node+ts`);
}

// known failures: every entry is complete, matches its own sample and no other entry's
const issues = loadIssues();
ok(new Set(issues.map((i) => i.id)).size === issues.length, `${issues.length} known failures with unique ids`);
for (const i of issues) {
  const bad = [];
  if (!i.title || !i.cause || !i.fix || typeof i.ask !== 'boolean' || !Array.isArray(i.scan)) bad.push('missing field');
  if (!(i.from >= 4) || (i.to != null && i.to < i.from) || (i.to ?? 0) > versions.latestMajor) bad.push('hop range');
  if (!['update', 'install', 'build', 'test', 'serve', 'runtime', 'modernize'].includes(i.stage)) bad.push('stage');
  if (!['maintainer', 'docs', 'reproduced', 'reported'].includes(i.evidence)) bad.push('evidence');
  if (!i.source?.length || i.source.some((s) => !s.startsWith('https://'))) bad.push('source');
  if (i.scan.some((s) => !s.file && !s.dep)) bad.push('scan without file or dep');
  const hits = i.match.length ? matchText(i.sample, { issues }).map((m) => m.issue.id) : [i.id];
  if (hits.join() !== i.id) bad.push(`sample matches: ${hits.join(', ') || 'nothing'}`);
  if (bad.length) ok(false, `known failure ${i.id}: ${bad.join('; ')}`);
}
ok(matchText('✔ Building...\nInitial chunk files | Names | Raw size\nApplication bundle generation complete. [4.2 seconds]\nChrome: Executed 44 of 44 SUCCESS\nAll files pass linting.', { issues }).length === 0, 'healthy output matches no known failure');
ok(matchText('\u001b[31merror NG0908: x\u001b[0m', { issues, hop: 21 })[0]?.thisHop === true && matchText('ERR_OSSL_EVP_UNSUPPORTED', { issues, hop: 21 })[0]?.thisHop === false, 'colors are ignored and other hops are marked');
ok(encodingProblem(Buffer.from([0xef, 0xbb, 0xbf, 0x61])) === 'UTF-8 BOM' && encodingProblem(Buffer.from([0x61, 0xe9, 0x62])) === 'not UTF-8' && encodingProblem(Buffer.from('é ✔')) === null, 'file encodings');

// the Nx version of a hop
{
  const all = ['18.2.0', '18.3.5', '19.0.0', '19.6.0', '19.8.15', '20.1.4', '20.8.4', '21.6.11', '22.0.0-beta.1'];
  const rows = [{ nxRange: '>=19.6.0 <22.3.0', nxRecommended: '~22.2.0' }, { nxRange: '>=19.1.0 <22.3.0', nxRecommended: '~22.2.0' }];
  ok(pickNx(rows, '18.2.0', all).version === '19.8.15', 'Nx moves to the first major that supports the hop');
  const registry = { 'nx@2.0.1': {}, '@nx/js@2.0.1': { '@nrwl/js': '2.0.1', tslib: '^2.0.0' }, 'nx@2.0.0': {}, '@nx/js@2.0.0': { '@nrwl/js': '2.0.0' }, '@nrwl/js@2.0.0': {} };
  const view = async (n, v) => registry[`${n}@${v}`] ?? null;
  ok((await missingFromRelease('2.0.1', ['nx', '@nx/js'], view)).join() === '@nrwl/js' && (await missingFromRelease('2.0.0', ['nx', '@nx/js'], view)).length === 0 && (await missingFromRelease('2.0.0', ['nx'], async () => undefined)).length === 0, 'an Nx release with an unpublished package is found, an unreachable registry is not a finding');
  ok(pickNx(rows, '20.1.4', all).stay === true, 'an Nx that already supports the hop stays');
  ok(pickNx([{ nxRange: '>=21.6.1 <=latest', nxRecommended: 'latest' }], '18.2.0', all).via.join() === '19.8.15,20.8.4', 'Nx majors in between are listed');
  ok(((p) => p.version === '19.8.15' && !p.via.length)(pickNx([{ nxRange: '>=20.0.0 <=latest', nxRecommended: 'latest' }, { nxRange: '>=19.6.0 <=latest', nxRecommended: 'latest' }], '18.2.0', all)), 'an Nx major that moves Angular itself is not treated as a step in between');
  ok(pickNx([{ nxRange: '>=8.12.4 <=9.6.0', nxRecommended: '9.6.0' }], '8.12.4', ['8.12.4', '9.6.0']).stay && pickNx([{ nxRange: '>=8.12.4 <=9.6.0', nxRecommended: '9.6.0' }], '8.11.0', ['8.12.4', '9.6.0']).version === '9.6.0', 'an exact recommendation of the matrix wins');
}

// failures that existed before the upgrade are compared, not excused
{
  const same = (check, a, b) => newFailures(parseFailures(check, a), parseFailures(check, b));
  const tsc = '\u001b[96mnode_modules/x/index.d.ts\u001b[0m:\u001b[93m16\u001b[0m:\u001b[93m49\u001b[0m - \u001b[91merror\u001b[0m\u001b[90m TS2314: \u001b[0mGeneric type';
  ok(same('typecheck', tsc, tsc.replace('16', '18')).length === 0, 'an old type error on another line is not new');
  ok(same('typecheck', tsc, `${tsc}\nsrc/a.ts(3,1): error TS2304: Cannot find name`).join() === 'src/a.ts TS2304', 'a type error next to an old one is new');
  ok(same('build', 'Error: src/a.ts:1:2 - error NG8001: x', 'Error: src/a.ts:1:2 - error NG8001: x\n\n✘ [ERROR] NG8002: y [plugin angular-compiler]\n\n    src/b.html:4:5:\n').join() === 'src/b.html NG8002', 'build errors of both CLI formats');
  ok(same('lint', '/w/src/a.ts\n  1:2  error  No any  no-explicit-any\n', '/x/src/a.ts\n  1:2  error  No any  no-explicit-any\n  9:2  error  No any  no-explicit-any\n').join() === 'src/a.ts no-explicit-any', 'lint errors are counted per file and rule');
  ok(same('test', '  ● Suite › old', '  ● Suite › old\n  ● Suite › new').join() === 'Suite › new' && same('test', 'Chrome 1.0 (Linux) A old FAILED', 'Chrome 2.0 (Linux) A old FAILED').length === 0, 'failing tests are compared by name');
  ok(same('build', 'Error: exit 12', 'Error: exit 13').length === 0 && same('build', 'Error: a', 'Error: b').length === 1, 'an unknown format is compared by its error lines');
}

// where a package moves in a hop
{
  const pkg = (peer, ...rows) => rows.map(([version, range]) => ({ version, peerDependencies: range ? { [peer]: range } : {} }));
  const move = (name, list, current, from, ...targets) => { const r = planMoves({ name, list, current, from, targets, versions }).perTarget; return targets.map((m) => `${r[m].move}:${r[m].version}`).join(' '); };
  ok(move('@ngrx/store', pkg('@angular/core', ['17.2.0', '^17.0.0'], ['18.1.1', '^18.0.0'], ['19.2.1', '^19.0.0']), '17.2.0', 17, 18, 19) === 'after:18.1.1 after:19.2.1', 'NgRx follows core');
  ok(move('@ngrx/router-store', pkg('@angular/router', ['20.1.0', '^20.0.0'], ['21.1.1', '^21.0.0'], ['22.0.1', '^22.0.0']), '20.1.0', 20, 21, 22) === 'after:21.1.1 with:22.0.1', 'from CLI 22 on only a range on @angular/core itself may lag behind');
  ok(move('ngx-build-plus', pkg('@angular-devkit/build-angular', ['15.0.0', '>=15.0.0'], ['17.0.0', '^17.0.0'], ['18.0.0', '^18.0.0']), '17.0.0', 17, 18) === 'with:18.0.0', 'a strict builder peer moves with core, and no downgrade is proposed');
  ok(move('primeng', pkg('@angular/cdk', ['18.0.2', '^18.0.0'], ['19.1.4', '^19.0.0']), '18.0.2', 18, 19) === 'material:19.1.4', 'a strict CDK peer moves with Material');
  ok(move('@angular-eslint/schematics', pkg('@angular/cli', ['17.5.3', '>= 17.0.0 < 18.0.0'], ['18.4.3', null], ['19.8.1', null]), '17.5.3', 17, 18, 19) === 'with:18.4.3 with:19.8.1', 'angular-eslint moves with core, also without a peer range');
  ok(move('jest-preset-angular', pkg('@angular/core', ['14.1.0', '>=15.0.0 <19.0.0'], ['14.6.2', '>=15.0.0 <21.0.0'], ['15.0.3', '>=18.0.0 <21.0.0']), '14.1.0', 17, 18, 19) === 'none:null before:14.6.2', 'a version for both majors goes first, with the smallest step');
  ok(move('same', pkg('@angular/core', ['3.0.0', '>=13.0.0'], ['18.0.0', '^18.0.0'], ['19.0.0', '^19.0.0']), '3.0.0', 15, 16, 17).startsWith('none:null none:null'), 'a version never moves to itself');
  {
    const ve = (rows) => Object.values(planMoves({ name: 've', list: pkg('@angular/core', ...rows), current: '13.0.0', from: 14, targets: [15, 16, 17], versions, viewEngine: true }).perTarget).map((x) => `${x.move}:${x.version}`).join(' ');
    ok(ve([['13.0.0', '>=10.0.0'], ['14.0.0', '>=13.0.0'], ['15.0.0', '>=16.0.0']]) === 'none:null before:14.0.0 none:null', 'a View Engine only version moves before v16, whatever its range says');
    ok(ve([['13.0.0', '>=10.0.0']]).split(' ')[1] === 'blocked:null', 'a View Engine only package without an Ivy release is blocked at v16');
  }
  ok(move('undeclared', [{ version: '1.0.0' }, ...pkg('@angular/core', ['2.0.0', '^9.0.0'])], '1.0.0', 15, 16) === 'unknown:null', 'no declared range is unknown, not blocked');
  {
    const gap = planMoves({ name: 'gap', list: pkg('@angular/core', ['17.0.0', '^17.0.0'], ['19.0.0', '^19.0.0']), current: '17.0.0', from: 17, targets: [18, 19], versions }).perTarget;
    ok(gap[18].move === 'blocked' && gap[18].bridged && gap[18].later === 19 && gap[19].move !== 'blocked', 'a skipped major is reported with the major that is supported again');
    const old = (range) => planMoves({ name: 'old', list: pkg('@angular/core', ['10.0.1', range]), current: '10.0.1', from: 12, targets: [13], versions }).perTarget[13];
    ok(old('^10.0.0').outside && !old('^12.0.0').outside && old('^12.0.0').bridged, 'a package that is already out of its range is marked');
  }
  ok(move('gone', pkg('@angular/core', ['3.0.0', '^10.0.0']), '3.0.0', 10, 11) === 'blocked:null', 'no version means blocked');
  ok(commandNames(['@ngrx/effects', '@ngrx/store', 'primeng', '@angular-eslint/builder']).join() === '@ngrx/store,primeng,@angular-eslint/builder', 'a family is named by its lead package');
}

// fixtures
const fxRoot = path.join(SKILL_ROOT, 'evals', 'fixtures');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'amm-selftest-'));
for (const name of fs.readdirSync(fxRoot).filter((n) => fs.statSync(path.join(fxRoot, n)).isDirectory())) {
  const dir = path.join(tmp, name);
  fs.cpSync(path.join(fxRoot, name), dir, { recursive: true });
  const d = run(process.execPath, [path.join(SKILL_ROOT, 'scripts', 'detect.mjs'), '--quiet'], { cwd: dir, timeoutMs: 60000 });
  ok(d.code === 0, `detect ${name}`);
  const prof = readJson(path.join(dir, '.migration', 'profile.json'), {});
  const expected = { 'angularjs-hybrid': 'angularjs-to-angular', 'mfe-host-v16': 'micro-frontends', 'nx-v17-monorepo': 'nx-monorepo', 'lib-author-v18': 'library-author', 'v12-enterprise-app': 'enterprise-app', 'v15-small-app': 'small-app', 'v22-modernize-only': 'small-app', 'v15-material-legacy': 'enterprise-app', 'v16-universal-ssr': 'enterprise-app', 'v10-agm-blocked': 'small-app' }[name];
  if (expected) ok(prof.suggestedPlaybook === expected, `${name} playbook ${prof.suggestedPlaybook}`);
  if (prof.start?.angularMajor && prof.start.angularMajor < versions.latestMajor) {
    const p = run(process.execPath, [path.join(SKILL_ROOT, 'scripts', 'plan.mjs')], { cwd: dir, timeoutMs: 60000 });
    ok(p.code === 0 && fs.existsSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md')), `plan ${name}`);
  }
}

const script = (dir, name, ...a) => run(process.execPath, [path.join(SKILL_ROOT, 'scripts', name), ...a], { cwd: dir, timeoutMs: 60000 });
const put = (dir, file, text) => { const f = path.join(dir, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

// real CLI syntax: `ng run` rejects --configuration, and Universal needs its server target built
{
  const dir = path.join(tmp, 'v16-universal-ssr');
  const cmds = planChecks(dir, readJson(path.join(dir, '.migration', 'profile.json')), loadGateConfig(dir)).filter((c) => c.check === 'build').map((c) => c.cmd.slice(-2).join(' '));
  ok(/^run [\w-]+:build:production,run [\w-]+:server(:production)?$/.test(cmds.join()), `build commands: ${cmds.join(', ')}`);
}

// AngularJS only: no hops
{
  const dir = path.join(tmp, 'angularjs-only');
  put(dir, 'package.json', '{"name":"old","dependencies":{"angular":"1.8.3"}}');
  put(dir, 'app/a.js', "angular.module('a', []);");
  script(dir, 'detect.mjs', '--quiet');
  ok(script(dir, 'plan.mjs').code === 0 && readJson(path.join(dir, '.migration', 'state.json')).hops.length === 0, 'AngularJS only plans no hops');
}

// standalone is the default from v19
{
  const dir = path.join(tmp, 'standalone-default');
  put(dir, 'package.json', '{"name":"s","dependencies":{"@angular/core":"^22.0.0"}}');
  put(dir, 'src/a.ts', "@Component({ selector: 'a' }) class A {}\n@Component({ selector: 'b', standalone: false }) class B {}");
  script(dir, 'detect.mjs', '--quiet');
  ok(readJson(path.join(dir, '.migration', 'profile.json')).ratios.standalone === 0.5, 'standalone ratio on v19+');
}

// the project scan finds the conditions, and only on the hops where they matter
{
  const dir = path.join(tmp, 'scan');
  put(dir, 'package.json', '{"name":"s","dependencies":{"@angular/core":"^21.0.0"}}');
  put(dir, 'tsconfig.json', '{ "compilerOptions": { "rootDir": "./src", "baseUrl": "./" }, "angularCompilerOptions": { "strictTemplates": false } }');
  put(dir, 'src/app.config.ts', 'export const c = { providers: [provideClientHydration(\n  withEventReplay(),\n)] };');
  const ids = (hop) => scanProject(dir, { hops: [hop] }).map((h) => h.issue.id);
  const at22 = ids(22);
  ok(['v22-path-does-not-exist', 'v22-ng4003', 'v22-hydration-double-comma', 'ts6-deprecated-option'].every((i) => at22.includes(i)), `scan before v22: ${at22.join(', ')}`);
  ok(ids(21).length === 0, 'the same project has nothing known on v21');
  put(dir, 'src/list.html', '<li *ngFor="let i of items; trackBy byId">{{ i }}</li>');
  ok(scanProject(dir, { stage: 'modernize' }).some((h) => h.issue.id === 'control-flow-trackby') && !ids(22).includes('control-flow-trackby'), 'schematic problems are listed for Phase 4 only');
  const at18 = () => ids(18).includes('http-module-import-removed');
  put(dir, 'src/shared.ts', '@NgModule({ imports: [HttpClientModule] }) class A {}');
  ok(!at18(), 'HttpClientModule in imports is what the migration handles');
  put(dir, 'src/shared.ts', '@NgModule({\n  exports: [CommonModule,\n    HttpClientModule] }) class A {}');
  ok(at18(), 'HttpClientModule in exports is found before v18');
  put(dir, 'update.log', 'npm error code ERESOLVE');
  const d = script(dir, 'diagnose.mjs', '--log', 'update.log', '--hop', '22');
  ok(d.code === 0 && /\[eresolve\][\s\S]*fix:/.test(d.stdout), 'diagnose explains a saved log');
}

// deps-check sees every release, not only the newest of each major (fake npm on PATH). The fake prints
// what npm 11 prints: bare values when the first version has one of the fields, and no prerelease for >=0.0.0.
{
  const dir = path.join(tmp, 'deps');
  put(dir, 'package.json', '{"name":"d","dependencies":{"@angular/core":"^13.0.0","zero-major":"0.10.0","only-beta":"13.0.0-beta.1","forked":"https://example.test/forked.git#v2","renamed":"npm:zero-major@0.10.0","open-range":"12.0.0"}}');
  put(dir, 'bin/npm.mjs', `import { satisfies } from ${JSON.stringify(new URL('./lib/common.mjs', import.meta.url).href)};
const all = {
  'zero-major': { '0.1.0': null, '0.10.0': '^13.0.0', '0.11.0': '^14.0.0', '0.12.0': '^15.0.0' },
  'only-beta': { '13.0.0-beta.1': '^13.0.0', '14.0.0-beta.2': '^14.0.0', '15.0.0-beta.3': '^15.0.0' },
  'open-range': { '12.0.0': '>=12', '15.0.0': '>=15' },
};
const [, spec, ...fields] = process.argv.slice(2).filter((x) => x !== '--json');
const [name, range] = spec.split('@'), peers = all[name];
const any = (range || '').split(' || ').includes('>=0.0.0');
const rows = Object.keys(peers).filter((v) => fields[0] === 'versions' || (any ? !v.includes('-') : range.split(' || ').some((r) => r === v || satisfies(v, r))))
  .map((version) => Object.fromEntries(fields.map((f) => [f, { name, version, peerDependencies: peers[version] && { '@angular/core': peers[version] } }[f]]).filter(([, x]) => x)));
const bare = rows.length && Object.keys(rows[0]).length === 1;
console.log(JSON.stringify(fields[0] === 'versions' ? Object.keys(peers) : bare ? rows.map((r) => Object.values(r)[0]) : rows));`);
  put(dir, 'bin/npm.cmd', '@node "%~dp0npm.mjs" %*\r\n');
  put(dir, 'bin/npm', '#!/bin/sh\nexec node "$(dirname "$0")/npm.mjs" "$@"\n');
  fs.chmodSync(path.join(dir, 'bin', 'npm'), 0o755);
  script(dir, 'detect.mjs', '--quiet');
  run(process.execPath, [path.join(SKILL_ROOT, 'scripts', 'deps-check.mjs'), '--to', '15'], { cwd: dir, timeoutMs: 60000, projectNode: path.join(dir, 'bin') });
  const found = readJson(path.join(dir, '.migration', 'deps-check.json'), {}).packages || [];
  const open = found.find((x) => x.name === 'open-range');
  script(dir, 'plan.mjs', '--to', '15');
  ok(open?.perTarget[15].newer === '15.0.0' && !open.perTarget[14].newer && /open range.*`open-range@12\.0\.0` \(newest for v15: 15\.0\.0\)/.test(fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8')), 'an old build with an open range is named in the plan');
  const p = found.find((x) => x.name === 'zero-major'), beta = found.find((x) => x.name === 'only-beta');
  ok(p?.blockedAt === null && p.perTarget[14].best === '0.11.0', 'deps-check finds a compatible older minor');
  ok(!found.some((x) => x.name === 'forked') && readJson(path.join(dir, '.migration', 'deps-check.json')).external[0].name === 'forked', 'a git dependency is not looked up on npm');
  ok(found.find((x) => x.name === 'renamed')?.perTarget[14].best === '0.11.0', 'an npm alias is looked up under its real name');
  ok(beta?.blockedAt === null && beta.perTarget[15].version === '15.0.0-beta.3', 'deps-check finds packages that only publish prereleases');
}

// the diff scan reports new suppressions, not old lines that a migration indented
{
  const dir = path.join(tmp, 'diffscan');
  const git = (...a) => run('git', ['-c', 'user.name=selftest', '-c', 'user.email=selftest@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: dir, timeoutMs: 60000 });
  put(dir, 'src/a.ts', '@D({\n  // eslint-disable-next-line x\n  s: 1\n})\n'); put(dir, 'src/b.ts', 'let b;\n');
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  put(dir, 'src/a.ts', '@D({\n    // eslint-disable-next-line x\n    s: 1,\n    standalone: false\n})\n');
  const count = () => scanDiff(dir, 'HEAD').findings.map((f) => f.file).join();
  ok(count() === '', 'an indented eslint-disable is not new');
  put(dir, 'src/a.ts', '@D({\n    // eslint-disable-next-line x\n    s: 1,\n    // eslint-disable-next-line x\n})\n'); put(dir, 'src/b.ts', '// eslint-disable-next-line x\nlet b;\n');
  ok(count() === 'src/a.ts,src/b.ts', `a second one and one in another file are new: ${count()}`);
}

// a large Nx workspace runs a target once for all projects
{
  const names = (n) => Array.from({ length: n }, (_, i) => ({ name: `lib${i}`, root: `libs/${i}`, targets: { test: '@nx/jest:jest' } }));
  const cmds = (n) => planChecks(tmp, { packageManager: { name: 'npm' }, workspace: { type: 'nx', projects: names(n) }, repo: {} }, { ...loadGateConfig(tmp), checks: ['test'] }).map((c) => c.cmd.join(' '));
  ok(cmds(11).join() === 'npx --no-install nx run-many --target=test --all --skip-nx-cache' && cmds(3).length === 3, 'large Nx workspaces use run-many');
  const nx23 = path.join(tmp, 'nx23'); put(nx23, 'package.json', JSON.stringify({ devDependencies: { nx: '23.3.3' } }));
  ok(planChecks(nx23, { packageManager: { name: 'npm' }, workspace: { type: 'nx', projects: names(11) }, repo: {} }, { ...loadGateConfig(nx23), checks: ['test'] })[0].cmd.includes('--output-style=static'), 'Nx 23 shows the output of passing tests');
}

// an old CLI downloads the newest CLI instead of the one for the hop
{
  ok(['12.2.14', '13.3.11', '14.0.0', '22.0.0'].every(cliFindsRunner) && !['8.3.29', '9.1.15', '10.2.3', '11.2.15', '12.2.6', '13.0.3'].some(cliFindsRunner), 'CLI versions that find the right update runner');
  const planOf = (core, cli, to) => { const dir = path.join(tmp, `cli-${cli}`); put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': core, '@angular/material': core }, devDependencies: { '@angular/cli': cli } })); put(dir, 'angular.json', '{"projects":{}}'); script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', String(to)); return fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8'); };
  const old = planOf('12.2.6', '12.2.6', 14);
  ok(old.includes('`NG_DISABLE_VERSION_CHECK=1 npx @angular/cli@13 update @angular/core@13 @angular/cli@13 --create-commits`') && old.includes('`npx ng update @angular/material@13') && old.includes('`npx ng update @angular/core@14'), 'only the commands that run on an old CLI name the CLI');
  const v5 = planOf('5.2.0', '1.7.4', 9);
  ok(v5.indexOf('npx @angular/cli@6 update @angular/cli@6`') > 0 && v5.indexOf('npx @angular/cli@6 update @angular/core@6`') > v5.indexOf('npx @angular/cli@6 update @angular/cli@6`') && v5.includes('npx @angular/cli@9 update @angular/material@9 --create-commits'), 'v6 updates the CLI alone first, and CLI 6 to 9 are always named');
}

ok(retryHeapMb(16 * 2 ** 30, 7 * 2 ** 30) === 4300 && retryHeapMb(16 * 2 ** 30, 0) === 8192 && retryHeapMb(8 * 2 ** 30, 2 ** 63) === 4915, 'the memory retry respects the limit of the container');

ok(newFailures(parseFailures('e2e', 'E/launcher - session not created: error 199'), parseFailures('e2e', "E/launcher - session not created: error 199\nWarning: 1 rules skipped due to selector errors:\n  legend + * -> Cannot read property 'type' of undefined\n✔ done")).length === 0 && newFailures(parseFailures('e2e', 'error a'), parseFailures('e2e', 'Warning: x\n  detail\nerror a\nerror b')).length === 1, 'a new warning is not a new failure, a new error is');

{
  const warn = "\nWarning: src/a.html:12:38 - warning NG8107: The left side of this optional chain operation can be replaced\n\n12             {{ 'x' | translate:{min: form?.get('name')?.errors?.minlength} }}\n                    ~~~~\n\n  src/a.ts:15:16\n    15   templateUrl: './a.html',\n    Error occurs in the template of component A.\n\n";
  ok(newFailures(parseFailures('e2e', 'error a'), parseFailures('e2e', 'error a' + warn)).length === 0 && newFailures(parseFailures('e2e', 'error a'), parseFailures('e2e', 'error a' + warn + 'error b')).length === 1 && newFailures(parseFailures('e2e', 'error a'), parseFailures('e2e', 'error a' + warn + '  ✖ Error: login fails')).length === 1, 'template warnings are not failures, errors after them are');
}

// projects and suites that stop before they check anything are failures too
{
  const nx = (names, extra = '') => `src/a.ts\n  1:2  error  Old  no-x\n${extra}\n\n NX   Running target lint for 9 projects failed\n\nFailed tasks:\n\n${names.map((n) => `- ${n}:lint\n`).join('')}\nerror Command failed with exit code 1.\n`;
  const added = newFailures(parseFailures('lint', nx(['a'])), parseFailures('lint', nx(['a', 'b'], " NX   Cannot find module 'angular-eslint'\nError: Cannot find module 'angular-eslint'")));
  ok(added.includes('task b:lint') && added.some((x) => x.startsWith('stopped: Error: Cannot find module')) && added.length === 2, `a lint run that stops early is a new failure: ${added}`);
  const jest = 'FAIL web-a libs/a/src/a.spec.ts (5.1 s)\n  ● Test suite failed to run\n\n    NG0400\n';
  ok(newFailures(parseFailures('test', '  ● x › y\n'), parseFailures('test', `  ● x › y\n${jest}`)).join() === 'suite libs/a/src/a.spec.ts', 'a suite that cannot start is a new failure');
}

// tests run the way the project's own script does
{
  const dir = path.join(tmp, 'test-config');
  put(dir, 'angular.json', JSON.stringify({ projects: { a: { architect: { test: { builder: '@angular-devkit/build-angular:karma', configurations: { ci: {} } } } } } }));
  const cmd = planChecks(dir, { packageManager: { name: 'npm' }, workspace: { type: 'angular-cli', configFile: 'angular.json', projects: [{ name: 'a', root: '', targets: { test: 'x:karma' } }] }, repo: { scripts: { test: 'ng test --source-map=true --configuration ci --code-coverage' } } }, { ...loadGateConfig(dir), checks: ['test'] })[0].cmd.join(' ');
  ok(cmd === 'npx --no-install ng run a:test:ci --source-map=true --watch=false --browsers=ChromeHeadless', `test command: ${cmd}`);
}

// an Nx plan never tells anyone to use ng update
{
  const dir = path.join(tmp, 'nx-plan');
  put(dir, 'nx.json', '{}'); put(dir, 'apps/a/project.json', JSON.stringify({ name: 'a', targets: { build: { executor: '@nx/angular:webpack-browser' } } }));
  put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '17.3.2', '@angular/material': '17.3.2', '@ngrx/store': '17.0.1' }, devDependencies: { nx: '18.2.0', '@nx/angular': '18.2.0', '@angular-eslint/eslint-plugin': '17.3.0' } }));
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', '18');
  const md = fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8').split('\n').filter((l) => l.includes('ng update') && !l.includes('Use nx migrate, not ng update'));
  ok(md.length === 0, `Nx plan without ng update: ${md[0] || ''}`);
}

// a workspace without @nx/angular moves the package groups first and installs once
{
  const dir = path.join(tmp, 'nx-no-plugin');
  put(dir, 'nx.json', '{}'); put(dir, 'apps/a/project.json', JSON.stringify({ name: 'a', targets: {} }));
  put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '21.2.20', '@angular/cdk': '21.2.14' }, devDependencies: { nx: '23.3.0' } }));
  script(dir, 'detect.mjs', '--quiet');
  put(dir, '.migration/deps-check.json', JSON.stringify({ packages: [], external: [], nx: { current: '23.3.0', plugin: null, perTarget: { 22: { version: '23.3.0', stay: true, via: [] } } } }));
  script(dir, 'plan.mjs', '--to', '22');
  const md = fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8');
  const at = ['nx migrate @angular/core@22', 'migrations.core.json', 'nx migrate @angular/cli@22', 'nx migrate @angular/cdk@22', 'Set `typescript`', '--run-migrations=migrations.<group>.json'].map((x) => md.indexOf(x));
  ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), `Nx without its Angular plugin: ${at}`);
}

// steps that must be done before a hop get their own number in it
{
  const dir = path.join(tmp, 'steps');
  put(dir, 'angular.json', '{"projects":{}}'); put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '16.2.12', '@angular/material': '16.2.14' }, devDependencies: { eslint: '^8.57.0', '@angular-eslint/schematics': '16.3.1' } }));
  put(dir, 'src/a.ts', "import { MatLegacyButtonModule } from '@angular/material/legacy-button';");
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', '22');
  const part = (v) => fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8').split('### ').find((x) => x.startsWith(v));
  ok(/\d\. Before the hop.*mdc-migration/.test(part('v16-to-v17')) && /\d\. Before the hop.*ESLint 8 to 9/.test(part('v21-to-v22')) && !part('v20-to-v21').includes('ESLint 8 to 9'), 'MDC and ESLint 9 are steps of the plan');
  put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '16.2.12' }, devDependencies: { eslint: '^7.13.0', '@angular-eslint/eslint-plugin': '16.3.1' } }));
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', '22', '--force-replan');
  ok(/\d\. Before the hop.*ESLint 7 to 8\.57/.test(part('v16-to-v17')) && /\d\. Before the hop.*ESLint 8 to 9/.test(part('v21-to-v22')), 'ESLint 8 comes before angular-eslint 17');
}

// View Engine only packages
{
  put(tmp, 've/node_modules/@a/b/a-b.metadata.json', '{"__symbolic":"module","metadata":{"M":{"decorators":[{"expression":{"__symbolic":"reference","module":"@angular/core","name":"NgModule","line":3}}]}}}'); put(tmp, 've/node_modules/c/c.metadata.json', '{"__symbolic":"module","metadata":{"untilDestroyed":{"__symbolic":"function"}}}');
  ok(isViewEngineOnly(path.join(tmp, 've'), '@a/b') && !isViewEngineOnly(path.join(tmp, 've'), 'c') && !isViewEngineOnly(path.join(tmp, 've'), 'd'), 'View Engine packages are recognized');
}

// a package kept outside its range needs --force in every later hop too
{
  const dir = path.join(tmp, 'kept');
  put(dir, 'angular.json', '{"projects":{}}'); put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '12.2.6', gone: '1.0.0', rxjs: '6.6.7' }, devDependencies: { '@angular/cli': '12.2.18' } }));
  put(dir, 'node_modules/gone/package.json', JSON.stringify({ version: '1.0.0', peerDependencies: { '@angular/core': '^10.0.0', '@angular/cli': '^10.0.0', rxjs: '^6.6.0', other: '1' } }));
  script(dir, 'detect.mjs', '--quiet');
  put(dir, '.migration/deps-check.json', JSON.stringify({ external: [], packages: [{ name: 'gone', current: '1.0.0', blockedAt: 13, perTarget: { 13: { move: 'blocked' }, 14: { move: 'blocked' }, 15: { move: 'after', version: '2.0.0' } } }] }));
  script(dir, 'plan.mjs', '--to', '15');
  const hops = fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8').split('### ').filter((x) => /^v\d/.test(x)).map((x) => [x.includes('**Blocked: gone**'), x.includes('Only if the user keeps `gone`: add `--force`')].map(Number).join(''));
  fs.copyFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), path.join(dir, 'first.md'));
  put(dir, '.migration/deps-check.json', JSON.stringify({ external: [], packages: [{ name: '@flowjs/ngx-flow', followsAngular: true, perTarget: { 13: { move: 'with', version: '0.7.2' } } }, { name: 'codelyzer', perTarget: { 13: { move: 'replaced', note: 'use angular-eslint' }, 14: { move: 'replaced', note: 'use angular-eslint' } } }] }));
  script(dir, 'plan.mjs', '--to', '14', '--force-replan');
  const md = fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8');
  ok(md.includes('@flowjs/ngx-flow@0.7.2') && md.split('`codelyzer` has no version for Angular').length === 2, 'a package behind its own scheme keeps its version, a replaced one is removed once');
  ok(fs.readFileSync(path.join(dir, 'first.md'), 'utf8').includes('"overrides": {"gone":{"@angular/core":"$@angular/core","@angular/cli":"$@angular/cli"}}'), 'a kept package gets its own npm override, without the RxJS of the CLI');
  put(dir, 'package-lock.json', '{"lockfileVersion":1}'); put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '12.2.6' }, devDependencies: { reporter: '1.7.0', 'jasmine-core': '3.6.0' } }));
  for (const [n, v, peerDependencies] of [['@angular/core', '12.2.6'], ['jasmine-core', '3.6.0'], ['reporter', '1.7.0', { 'jasmine-core': '>=3.8' }]]) put(dir, `node_modules/${n}/package.json`, JSON.stringify({ version: v, peerDependencies }));
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', '14', '--force-replan');
  ok(/## Leaving npm 6[\s\S]*reporter@1\.7\.0` needs `jasmine-core` `>=3\.8`, installed is 3\.6\.0/.test(fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8')), 'peer conflicts that npm 6 hid are listed');
  ok(hops.join() === '11,01,00', `a kept package is named in every hop it blocks: ${hops}`);
}

// patches are tied to one version
{
  const dir = path.join(tmp, 'patched');
  for (const f of ['@angular+core+15.2.10.patch', 'echarts+5.5.0.patch', 'a++@b+c+1.0.0+001+text.patch', 'notes.md']) put(dir, `patches/${f}`, '');
  put(dir, 'angular.json', '{"projects":{}}');
  put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': '15.2.10', left: 'patch:left@npm%3A1.3.0#~/.yarn/patches/left-npm-1.3.0.patch' }, pnpm: { patchedDependencies: { '@x/y@2.0.0': 'patches/x__y.patch' } } }, null, 2));
  ok(patchedPackages(dir).map((p) => `${p.name}@${p.version}`).sort().join() === '@angular/core@15.2.10,@b/c@1.0.0,@x/y@2.0.0,echarts@5.5.0,left@1.3.0', `patches of three package managers: ${patchedPackages(dir).map((p) => p.name)}`);
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'plan.mjs', '--to', '16');
  const md = fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8');
  ok(md.includes('**Patched: @angular/core@15.2.10**') && !md.includes('Patched: echarts'), 'the plan names the patches a hop breaks');
}

// spec files are type checked from the baseline on, also when the test target names no tsconfig
{
  const dir = path.join(tmp, 'spec-types');
  put(dir, 'libs/a/project.json', JSON.stringify({ name: 'a', targets: { test: { executor: '@nx/jest:jest', options: { jestConfig: 'libs/a/jest.config.ts' } } } })); put(dir, 'libs/a/tsconfig.spec.json', '{}');
  const cmds = planChecks(dir, { packageManager: { name: 'npm' }, workspace: { type: 'nx', projects: [{ name: 'a', root: 'libs/a', targets: { test: '@nx/jest:jest' } }] }, repo: { scripts: {} } }, { ...loadGateConfig(dir), checks: ['typecheck'] }).map((c) => c.cmd.join(' '));
  ok(cmds.some((c) => c.includes('-p libs/a/tsconfig.spec.json')), `spec type check: ${cmds}`);
}

// a Yarn 1 install that would answer "Already up-to-date" is checked in full
{
  const dir = path.join(tmp, 'yarn1');
  put(dir, 'node_modules/.yarn-integrity', '{}'); put(dir, '.migration/baseline.json', JSON.stringify({ results: [{ check: 'install', project: '*', heapMb: 777 }] }));
  const { results: [r] } = await runChecks(dir, { packageManager: { name: 'yarn' }, workspace: { projects: [] }, repo: { scripts: {} }, ecosystem: { ssr: { universal: [] } } }, { ...loadGateConfig(dir), checks: ['install'], commands: { install: ['node', '-e', "process.exit(require('fs').existsSync('node_modules/.yarn-integrity') || !process.env.NODE_OPTIONS.includes('=777') ? 1 : 0)"] } }, { label: 't', logDir: path.join(dir, 'logs') });
  ok(r.status === 'pass', `Yarn 1 install runs in full, with the memory of the baseline: ${JSON.stringify(r)}`);
}

// ngcc rewrites library types during the build, so types are checked after it on v9 to v15
{
  const order = (core) => { const dir = path.join(tmp, `order-${core}`); put(dir, 'package.json', JSON.stringify({ dependencies: { '@angular/core': core } })); put(dir, 'tsconfig.json', '{}'); put(dir, 'angular.json', JSON.stringify({ projects: { a: { architect: { build: { builder: 'x:browser' } } } } })); return planChecks(dir, { packageManager: { name: 'npm' }, workspace: { type: 'angular-cli', configFile: 'angular.json', projects: [{ name: 'a', root: '', targets: { build: 'x:browser' } }] }, repo: { scripts: {} } }, { ...loadGateConfig(dir), checks: ['typecheck', 'build'] }).map((c) => c.check).join(); };
  ok(order('^15.2.0') === 'build,typecheck' && order('~9.1.0') === 'build,typecheck' && order('^16.0.0') === 'typecheck,build' && order('^8.2.0') === 'typecheck,build', 'types are checked after the build while ngcc exists');
}

// versions kept in a pnpm or Yarn catalog, and secondary entry points
{
  const dir = path.join(tmp, 'catalog');
  put(dir, 'package.json', '{"name":"c","dependencies":{"@angular/core":"catalog:","@ngrx/store":"catalog:state"}}');
  put(dir, 'pnpm-workspace.yaml', 'packages:\n  - "apps/*"\ncatalog:\n  "@angular/core": ^19.2.0 # shared\n  rxjs: 7.8.0\ncatalogs:\n  state:\n    \'@ngrx/store\': 19.1.0\n');
  put(dir, 'libs/a/ng-package.json', '{}'); put(dir, 'libs/a/package.json', '{"name":"@x/a"}'); put(dir, 'libs/a/testing/ng-package.json', '{}');
  script(dir, 'detect.mjs', '--quiet');
  const p = readJson(path.join(dir, '.migration', 'profile.json'), {});
  ok(p.angular?.core?.major === 19 && p.ecosystem.ngrx[0]?.major === 19, 'versions are read from a catalog');
  ok(p.workspace.publishableLibs.length === 1, 'secondary entry points are not counted as libraries');
}

// the plan puts each package in the right command
{
  const dir = path.join(tmp, 'plan-moves');
  put(dir, 'package.json', '{"name":"p","dependencies":{"@angular/core":"^18.0.0","@angular/cdk":"^18.0.0","@ngrx/store":"^18.0.0","@ngrx/effects":"^18.0.0","primeng":"18.0.2","jest-preset-angular":"14.1.0"},"devDependencies":{"@angular/cli":"^18.0.0","angular-eslint":"18.4.3"}}');
  script(dir, 'detect.mjs', '--quiet');
  const plan = () => { script(dir, 'plan.mjs', '--to', '19', '--force-replan'); return fs.readFileSync(path.join(dir, '.migration', 'MIGRATION_PLAN.md'), 'utf8'); };
  let text = plan();
  ok(text.includes('ng update @angular/core@19 @angular/cli@19 angular-eslint@19 --create-commits') && text.includes('ng update @ngrx/store@19'), 'plan without deps-check places the known families');
  const row = (name, move, version, followsAngular = false) => ({ name, followsAngular, blockedAt: null, perTarget: { 19: { move, version, needs: {} } } });
  writeJson(path.join(dir, '.migration', 'deps-check.json'), { generatedAt: 'x', packages: [row('@ngrx/store', 'after', '19.2.1', true), row('@ngrx/effects', 'after', '19.2.1', true), row('angular-eslint', 'with', '19.8.1', true), row('primeng', 'material', '19.1.4'), row('jest-preset-angular', 'before', '14.6.2')] });
  text = plan();
  const order = ['`jest-preset-angular@14.6.2`', 'ng update @angular/core@19 @angular/cli@19 angular-eslint@19 --create-commits', 'ng update @angular/cdk@19 primeng@19.1.4 --create-commits', 'ng update @ngrx/store@19 --create-commits'].map((x) => text.indexOf(x));
  ok(order.every((x, i) => x > (order[i - 1] ?? 0)) && !text.includes('@ngrx/effects@19'), 'plan orders before, core, Material and after');
}

// the gate and coverage, with stubbed commands and a fake installed Angular
{
  const dir = path.join(tmp, 'gate');
  fs.cpSync(path.join(fxRoot, 'v15-small-app'), dir, { recursive: true });
  const installed = (v) => { for (const p of ['core', 'cli']) put(dir, `node_modules/@angular/${p}/package.json`, JSON.stringify({ version: v })); };
  const server = () => put(dir, 'dist/app/server/main.js', "require('http').createServer((q, r) => r.end('<app-root ng-version=\"16\">x</app-root>')).listen(process.env.PORT);");
  const git = (...a) => run('git', ['-c', 'user.name=selftest', '-c', 'user.email=selftest@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: dir, timeoutMs: 60000 });
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'x'); };
  const problems = (...a) => { script(dir, 'verify.mjs', '--hop', '16', ...a); return readJson(path.join(dir, '.migration', 'gates', 'hop-16.json')).problems.join('\n'); };
  const green = () => { script(dir, 'coverage.mjs', '--hop', '16'); return readJson(path.join(dir, '.migration', 'state.json')).hops[0].status === 'green'; };
  put(dir, '.gitignore', 'node_modules\ndist\n');
  installed('15.2.9'); server();
  git('init', '-q'); commit();
  writeJson(path.join(dir, '.migration', 'gate.config.json'), { checks: ['install', 'build', 'ssr'], ssr: {}, commands: { install: ['node', '-e', '0'], build: ['node', '-e', '0'] } });
  script(dir, 'detect.mjs', '--quiet'); script(dir, 'baseline.mjs'); script(dir, 'plan.mjs', '--to', '16');

  ok(/core is 15\.2\.9, expected 16/.test(problems()), 'gate fails when Angular was not updated');
  installed('16.2.12');
  ok(problems('--only', 'install') === '', 'partial gate passes');
  for (const s of ['update-guide', 'migration', 'skill', 'curated']) script(dir, 'coverage.mjs', '--hop', '16', '--set-all-source', s, '--status', 'done', '--note', 'checked');
  ok(!green(), 'partial gate does not make the hop green');
  const items = readJson(path.join(dir, '.migration', 'checklists', 'hop-16.json')).items.filter((i) => i.status === 'done');
  ok(items.length > 0 && items.every((i) => i.note === 'checked'), 'checklist notes survive the next run');
  fs.rmSync(path.join(dir, 'dist'), { recursive: true });
  ok(/ssr .* could not run now/.test(problems()), 'gate fails when SSR disappears');
  put(dir, 'dist/app/server/main.js', "require('http').createServer((q, r) => { const ok = q.headers.host === 'shop.test' || (process.env.NG_ALLOWED_HOSTS || '').includes('localhost'); if (!ok) console.error('Header \"host\" with value \"' + q.headers.host + '\" is not allowed.'); r.end(ok ? '<app-root ng-version=\"16\">x</app-root>' : '<app-root></app-root>'); }).listen(process.env.PORT);");
  ok(/^ssr: Angular now rejects hosts/m.test(problems()), 'gate fails when host validation starts to reject hosts');
  const gateConfig = path.join(dir, '.migration', 'gate.config.json'), before = readJson(gateConfig);
  writeJson(gateConfig, { ...before, ssr: { host: 'shop.test' } });
  ok(!/ssr/.test(problems()), 'a listed production host passes');
  writeJson(gateConfig, { ...before, ssr: { host: 'other.test' } });
  ok(/no Angular-rendered markup/.test(problems()), 'a production host that is not listed fails');
  writeJson(gateConfig, before);
  server();
  put(dir, 'src/map.ts', "chart.fit(bounds);\n"); put(dir, 'NOTES.md', 'supports: any browser\n');
  put(dir, 'src/new.spec.ts', "fit('x', () => {});\n");
  ok(/uncommitted changes.*new\.spec\.ts/.test(problems()), 'gate fails on uncommitted files');
  commit();
  const found = problems();
  ok(/focused-or-skipped-test in src\/new\.spec\.ts/.test(found) && !/map\.ts|NOTES/.test(found), 'diff scan finds fit() and ignores .fit() and prose');
  put(dir, 'src/new.spec.ts', "it('x', () => {});\n"); commit();
  ok(problems() === '', 'full gate passes');
  {
    const own = fs.readFileSync(path.join(dir, 'package.json'), 'utf8'), pkg = JSON.parse(own), cfgFile = path.join(dir, '.migration', 'gate.config.json'), cfg = readJson(cfgFile), baseFile = path.join(dir, '.migration', 'baseline.json'), baseline = readJson(baseFile);
    put(dir, 'package.json', JSON.stringify({ ...pkg, dependencies: { ...pkg.dependencies, 'ui-kit': '15.0.0' } }));
    put(dir, 'node_modules/ui-kit/package.json', JSON.stringify({ version: '15.0.0', peerDependencies: { '@angular/core': '^15.0.0' } })); commit();
    ok(/peer: ui-kit@15\.0\.0 does not accept @angular\/core 16/.test(problems()), 'gate fails when a package was left on the old Angular');
    writeJson(baseFile, { ...baseline, peerMismatches: [{ name: 'ui-kit', version: '15.0.0', peer: '@angular/core' }] });
    ok(!/peer:/.test(problems()), 'a mismatch of the baseline is not new');
    writeJson(baseFile, baseline); writeJson(cfgFile, { ...cfg, acceptedPeers: [{ name: 'ui-kit', reason: 'abandoned, tested by hand' }] });
    ok(!/peer:/.test(problems()), 'the user can accept a package outside its range');
    writeJson(cfgFile, cfg); put(dir, 'package.json', own); commit();
  }
  const config = path.join(dir, '.migration', 'gate.config.json'), good = readJson(config);
  writeJson(config, { ...good, commands: { ...good.commands, build: ['node', '-e', 'console.error("Error: ERR_OSSL_EVP_UNSUPPORTED"); process.exit(1)'] } });
  const failing = script(dir, 'verify.mjs', '--hop', '16', '--only', 'build').stdout;
  ok(/KNOWN: build .*\[openssl-node17\]/.test(failing) && /openssl-node17/.test(script(dir, 'diagnose.mjs').stdout), 'a failed gate names the known failure');
  writeJson(config, good);
  ok(problems() === '', 'full gate passes again');
  const baseFile = path.join(dir, '.migration', 'baseline.json'), goodBase = readJson(baseFile);
  const oldError = 'src/a.ts(1,1): error TS1: x', breakBuild = (text) => writeJson(config, { ...good, commands: { ...good.commands, build: ['node', '-e', `console.log(${JSON.stringify(text)}); process.exit(1)`] } });
  writeJson(baseFile, { ...goodBase, results: goodBase.results.map((r) => (r.check === 'build' ? { ...r, status: 'fail', failures: parseFailures('build', oldError) } : r)) });
  breakBuild(oldError);
  ok(!/build/.test(problems('--only', 'build')), 'an old failure does not block');
  breakBuild(`${oldError}\nsrc/b.ts(1,1): error TS2: y`);
  ok(/already failed in the baseline, but 1 failure\(s\) are new: src\/b\.ts TS2/.test(problems('--only', 'build')), 'a new failure in a check that already failed blocks');
  writeJson(baseFile, goodBase); writeJson(config, good); problems();
  const main = fs.readFileSync(path.join(dir, 'src', 'main.ts'), 'utf8');
  put(dir, 'src/main.ts', 'broken (((');
  ok(!green(), 'a gate older than the code does not make the hop green');
  put(dir, 'src/main.ts', main);
  ok(green(), 'full gate and complete checklist make the hop green');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
