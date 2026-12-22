#!/usr/bin/env node
// Offline self-test for maintainers: semver subset, test-count parsing, SSR HTML analysis,
// data file consistency, that every static fixture can be detected and planned, and that the gate
// refuses to go green when it should. Runs in temporary copies; installs nothing. Needs git. Exit 0 when all checks pass.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { satisfies, minVersionOf, hopPath, readJson, writeJson, SKILL_ROOT, run } from './lib/common.mjs';
import { parseTestCounts, analyseSsrHtml, planChecks, loadGateConfig } from './lib/gates.mjs';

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

// parsers
ok(parseTestCounts('Chrome: Executed 42 of 44 (1 FAILED) (skipped 2)')?.passed === 41, 'karma counts');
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

// deps-check sees every release, not only the newest of each major (fake npm on PATH)
{
  const dir = path.join(tmp, 'deps');
  put(dir, 'package.json', '{"name":"d","dependencies":{"@angular/core":"^13.0.0","zero-major":"0.10.0"}}');
  put(dir, 'bin/npm.mjs', `import { satisfies } from ${JSON.stringify(new URL('./lib/common.mjs', import.meta.url).href)};
const peers = { '0.10.0': '^13.0.0', '0.11.0': '^14.0.0', '0.12.0': '^15.0.0' };
const [, spec, field] = process.argv.slice(2);
const range = spec.split('@')[1];
console.log(JSON.stringify(field === 'versions' ? Object.keys(peers) : Object.keys(peers).filter((v) => satisfies(v, range)).map((version) => ({ version, peerDependencies: { '@angular/core': peers[version] } }))));`);
  put(dir, 'bin/npm.cmd', '@node "%~dp0npm.mjs" %*\r\n');
  put(dir, 'bin/npm', '#!/bin/sh\nexec node "$(dirname "$0")/npm.mjs" "$@"\n');
  fs.chmodSync(path.join(dir, 'bin', 'npm'), 0o755);
  script(dir, 'detect.mjs', '--quiet');
  run(process.execPath, [path.join(SKILL_ROOT, 'scripts', 'deps-check.mjs'), '--to', '15'], { cwd: dir, timeoutMs: 60000, projectNode: path.join(dir, 'bin') });
  const p = readJson(path.join(dir, '.migration', 'deps-check.json'), {}).packages?.[0];
  ok(p?.blockedAt === null && p.perTarget[14].best === '0.11.0', 'deps-check finds a compatible older minor');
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
  server();
  put(dir, 'src/map.ts', "chart.fit(bounds);\n"); put(dir, 'NOTES.md', 'supports: any browser\n');
  put(dir, 'src/new.spec.ts', "fit('x', () => {});\n");
  ok(/uncommitted changes.*new\.spec\.ts/.test(problems()), 'gate fails on uncommitted files');
  commit();
  const found = problems();
  ok(/focused-or-skipped-test in src\/new\.spec\.ts/.test(found) && !/map\.ts|NOTES/.test(found), 'diff scan finds fit() and ignores .fit() and prose');
  put(dir, 'src/new.spec.ts', "it('x', () => {});\n"); commit();
  ok(problems() === '', 'full gate passes');
  const main = fs.readFileSync(path.join(dir, 'src', 'main.ts'), 'utf8');
  put(dir, 'src/main.ts', 'broken (((');
  ok(!green(), 'a gate older than the code does not make the hop green');
  put(dir, 'src/main.ts', main);
  ok(green(), 'full gate and complete checklist make the hop green');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
