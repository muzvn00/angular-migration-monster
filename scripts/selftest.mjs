#!/usr/bin/env node
// Offline self-test for maintainers: semver subset, test-count parsing, SSR HTML analysis,
// data file consistency and that every static fixture can be detected and planned.
// Runs in a temporary copy of each fixture; installs nothing. Exit 0 when all checks pass.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { satisfies, minVersionOf, hopPath, readJson, SKILL_ROOT, run } from './lib/common.mjs';
import { parseTestCounts, analyseSsrHtml } from './lib/gates.mjs';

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
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
