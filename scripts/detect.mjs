#!/usr/bin/env node
// Profiles an Angular / AngularJS workspace and writes .migration/profile.json.
// Read-only: it never installs, builds or changes project files (it only writes .migration/).

import fs from 'node:fs';
import path from 'node:path';
import {
  parseArgs, printHelpAndExit, readJson, readJsonLoose, readText, writeJson, exists, walk, rel,
  findProjectRoot, detectPackageManager, minVersionOf, majorOf, satisfies, loadData, gitStatus, run,
  migrationDir, saveState, appendLog, nowIso, declaredDeps,
} from './lib/common.mjs';

const HELP = `
Usage: node <skill>/scripts/detect.mjs [--root <dir>] [--quiet] [--max-files <n>]

Writes .migration/profile.json with versions, workspace type, builders, ecosystem packages,
code metrics and a risk score. Prints a short summary. Exit code 0 on success, 2 when the
folder has no package.json.
`;

const args = parseArgs(process.argv.slice(2), ['quiet', 'help']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const maxFiles = Number(args['max-files'] || 60000);
if (!exists(path.join(root, 'package.json'))) { console.error(`No package.json in ${root}`); process.exit(2); }

const versions = loadData('versions.json');
const pkg = readJson(path.join(root, 'package.json'), {});
const deps = declaredDeps(root, ['peerDependencies', 'dependencies', 'devDependencies']);
const allDepNames = Object.keys(deps);

function installed(name) {
  const p = readJson(path.join(root, 'node_modules', ...name.split('/'), 'package.json'), null);
  return p ? p.version : null;
}
function pkgInfo(name) {
  if (!(name in deps) && !installed(name)) return null;
  const declared = deps[name] || null;
  const inst = installed(name);
  return { declared, installed: inst, major: inst ? majorOf(inst) : majorOf(declared) };
}

const reasons = [];
let risk = 0;
const addRisk = (points, why) => { risk += points; reasons.push(`+${points} ${why}`); };

// ---------------------------------------------------------------- versions

const angular = {
  core: pkgInfo('@angular/core'),
  cli: pkgInfo('@angular/cli'),
  compilerCli: pkgInfo('@angular/compiler-cli'),
  buildAngular: pkgInfo('@angular-devkit/build-angular'),
  build: pkgInfo('@angular/build'),
  packages: allDepNames.filter((n) => n.startsWith('@angular/')).sort(),
};
const angularVersionsMismatch = angular.packages
  .filter((n) => !['@angular/cdk', '@angular/material', '@angular/material-moment-adapter', '@angular/material-luxon-adapter', '@angular/material-date-fns-adapter', '@angular/cli', '@angular/fire', '@angular/pwa', '@angular/google-maps', '@angular/youtube-player', '@angular/ssr', '@angular/build', '@angular/aria', '@angular/flex-layout', '@angular/cdk-experimental', '@angular/material-experimental'].includes(n))
  .map((n) => [n, pkgInfo(n)?.major]).filter(([, m]) => m && angular.core?.major && m !== angular.core.major);

const angularjs = {
  angularPackage: pkgInfo('angular'),
  upgrade: pkgInfo('@angular/upgrade'),
  bower: exists(path.join(root, 'bower.json')),
  angularModuleCalls: 0,
  files: [],
};

const node = { current: process.versions.node, projectFiles: {} };
for (const f of ['.nvmrc', '.node-version', '.tool-versions']) if (exists(path.join(root, f))) node.projectFiles[f] = readText(path.join(root, f)).trim().slice(0, 200);
if (pkg.volta) node.projectFiles.volta = pkg.volta;
if (pkg.engines?.node) node.projectFiles['package.json engines.node'] = pkg.engines.node;
const currentMajor = angular.core?.major ?? null;
const docsFor = (m) => versions.majors?.[m];
node.satisfiesCurrentAngular = currentMajor && docsFor(currentMajor)?.node ? satisfies(process.versions.node, docsFor(currentMajor).node) : null;

const tooling = {
  typescript: pkgInfo('typescript'),
  rxjs: pkgInfo('rxjs'),
  zonejs: pkgInfo('zone.js'),
  tslib: pkgInfo('tslib'),
};

// ---------------------------------------------------------------- workspace

const angularJsonPath = ['angular.json', '.angular-cli.json', 'workspace.json'].map((f) => path.join(root, f)).find(exists) || null;
const angularJson = angularJsonPath ? readJsonLoose(angularJsonPath, {}) : null;
const nxJson = exists(path.join(root, 'nx.json')) ? readJsonLoose(path.join(root, 'nx.json'), {}) : null;
const lernaJson = exists(path.join(root, 'lerna.json'));
const pnpmWorkspace = exists(path.join(root, 'pnpm-workspace.yaml'));

const projects = [];
function addProject(name, dir, cfg, source) {
  const targets = cfg.targets || cfg.architect || {};
  const t = {};
  for (const [tn, tv] of Object.entries(targets)) t[tn] = tv?.builder || tv?.executor || null;
  projects.push({ name, root: dir || '', type: cfg.projectType || (cfg.prefix ? 'application' : null), source, targets: t });
}
if (angularJson?.projects) {
  for (const [name, cfg] of Object.entries(angularJson.projects)) {
    if (typeof cfg === 'string') {
      const pj = readJsonLoose(path.join(root, cfg, 'project.json'), {});
      addProject(name, cfg, pj, 'workspace.json → project.json');
    } else addProject(name, cfg.root, cfg, rel(root, angularJsonPath));
  }
} else if (angularJson?.apps) {
  // Angular CLI 1.x (.angular-cli.json)
  for (const [i, a] of angularJson.apps.entries()) projects.push({ name: a.name || `app${i}`, root: a.root || 'src', type: 'application', source: '.angular-cli.json', targets: {} });
}
if (nxJson || !angularJson?.projects) {
  for (const f of walk(root, ['.json'], { limit: maxFiles })) {
    if (path.basename(f) !== 'project.json') continue;
    const pj = readJsonLoose(f, null);
    if (!pj) continue;
    const dir = rel(root, path.dirname(f));
    if (projects.some((p) => p.root === dir)) continue;
    addProject(pj.name || dir, dir, pj, 'project.json');
  }
}

const builders = {};
for (const p of projects) for (const [tn, b] of Object.entries(p.targets)) if (b) (builders[b] ||= []).push(`${p.name}:${tn}`);
const builderFlags = {
  browserWebpack: Object.keys(builders).some((b) => /:browser$/.test(b)),
  browserEsbuild: Object.keys(builders).some((b) => /:browser-esbuild$/.test(b)),
  application: Object.keys(builders).some((b) => /:application$/.test(b)),
  customWebpack: Object.keys(builders).some((b) => /custom-webpack|ngx-build-plus|webpack-browser/.test(b)),
  karma: Object.keys(builders).some((b) => /:karma$/.test(b)),
  jest: Object.keys(builders).some((b) => /jest/.test(b)) || 'jest' in deps,
  vitest: Object.keys(builders).some((b) => /vitest|unit-test/.test(b)) || 'vitest' in deps,
  protractor: Object.keys(builders).some((b) => /protractor/.test(b)) || 'protractor' in deps,
  cypress: Object.keys(builders).some((b) => /cypress/.test(b)) || 'cypress' in deps,
  playwright: Object.keys(builders).some((b) => /playwright/.test(b)) || '@playwright/test' in deps,
  ngPackagr: Object.keys(builders).some((b) => /ng-packagr|:library$/.test(b)) || 'ng-packagr' in deps,
  tslintBuilder: Object.keys(builders).some((b) => /tslint/.test(b)),
  eslintBuilder: Object.keys(builders).some((b) => /eslint/.test(b)),
  serverWebpack: Object.keys(builders).some((b) => /:server$/.test(b)),
  ssrDevServer: Object.keys(builders).some((b) => /ssr-dev-server/.test(b)),
  prerender: Object.keys(builders).some((b) => /prerender/.test(b)),
};

const libraries = projects.filter((p) => p.type === 'library' || Object.values(p.targets).some((b) => /ng-packagr|:library$/.test(b || '')));
const ngPackageFiles = walk(root, ['.json'], { limit: maxFiles }).filter((f) => path.basename(f) === 'ng-package.json').map((f) => rel(root, f));
const publishableLibs = ngPackageFiles.map((f) => {
  const pj = readJson(path.join(root, path.dirname(f), 'package.json'), {});
  // A secondary entry point (`lib/testing/ng-package.json`) has no package name of its own.
  if (!pj.name) return null;
  return { ngPackage: f, name: pj.name, version: pj.version || null, peerDependencies: pj.peerDependencies || {}, private: !!pj.private };
}).filter(Boolean);

let workspaceType = 'unknown';
if (nxJson) workspaceType = 'nx';
else if (angularJson?.projects) workspaceType = Object.keys(angularJson.projects).length > 1 ? 'angular-cli-multi-project' : 'angular-cli';
else if (angularJson?.apps) workspaceType = 'angular-cli-1.x';
else if (angular.core) workspaceType = 'angular-without-cli';
else if (angularjs.angularPackage || angularjs.bower) workspaceType = 'angularjs';

// ---------------------------------------------------------------- code scan

const srcFiles = walk(root, ['.ts', '.html', '.js', '.mjs', '.scss', '.css'], { limit: maxFiles })
  .filter((f) => !/\.d\.ts$/.test(f));
const metrics = {
  files: { ts: 0, html: 0, js: 0, styles: 0, spec: 0 },
  lines: 0,
  components: 0, directives: 0, pipes: 0, injectables: 0, ngModules: 0,
  standaloneTrue: 0, standaloneFalse: 0,
  controlFlowBlocks: 0, structuralDirectives: 0,
  signalApis: 0, decoratorInputs: 0, decoratorOutputs: 0, decoratorQueries: 0,
  constructorInjection: 0, injectFunction: 0,
  zoneDependent: 0, onPush: 0,
  testSkips: 0, tsIgnore: 0, explicitAny: 0,
};
const findings = {
  materialLegacyImports: [], materialThemeFiles: 0, entryComponents: 0, viewEngineHints: 0,
  routerTestingModule: 0, httpModule: 0, componentFactoryResolver: 0, hammerjs: 0,
  angularModuleCalls: [], universalImports: 0, platformServerRenderModule: 0, commonEngine: 0,
  i18nMarkers: 0, localize: false, moduleFederationConfigs: [], federationManifests: [],
};
const RX = {
  component: /@Component\s*\(/g, directive: /@Directive\s*\(/g, pipe: /@Pipe\s*\(/g, injectable: /@Injectable\s*\(/g, ngModule: /@NgModule\s*\(/g,
  standaloneTrue: /standalone\s*:\s*true/g, standaloneFalse: /standalone\s*:\s*false/g,
  controlFlow: /@(if|for|switch|defer)\s*[({]/g, structural: /\*ng(If|For|Switch|SwitchCase|SwitchDefault)\b/g,
  signalApis: /\b(input|output|model|viewChild|viewChildren|contentChild|contentChildren|signal|computed|linkedSignal|resource)\s*(\.\w+)?\s*[<(]/g,
  inputDec: /@Input\s*\(/g, outputDec: /@Output\s*\(/g, queryDec: /@(ViewChild|ViewChildren|ContentChild|ContentChildren)\s*\(/g,
  ctorInject: /constructor\s*\(\s*(@Inject\([^)]*\)\s*)?(private|public|protected|readonly)\s/g, injectFn: /\binject\s*\(\s*[A-Z]/g,
  zone: /\b(NgZone|runOutsideAngular|zone\.run|setTimeout|setInterval|ApplicationRef\.tick|fakeAsync|tick\(|flush\()\b/g,
  onPush: /ChangeDetectionStrategy\.OnPush/g,
  skip: /\b(xit|xdescribe|fit|fdescribe)\s*\(|\b(it|describe|test)\.(skip|only)\s*\(/g,
  tsIgnore: /@ts-ignore|@ts-nocheck/g, any: /:\s*any\b|<any>|as any\b/g,
  legacyMaterial: /@angular\/material\/legacy-[\w-]+/g,
  entryComponents: /entryComponents\s*:/g,
  routerTesting: /RouterTestingModule/g, httpModule: /from\s+['"]@angular\/http['"]/g,
  cfr: /ComponentFactoryResolver/g, hammer: /hammerjs|HammerModule|HAMMER_GESTURE_CONFIG/g,
  ngjsModule: /angular\.module\s*\(/g, universal: /@nguniversal\//g, renderModule: /renderModule(Factory)?\s*\(/g, commonEngine: /\bCommonEngine\b/g,
  i18n: /\bi18n(-[\w-]+)?=|\$localize`/g,
};
const count = (s, re) => (s.match(re) || []).length;
for (const f of srcFiles) {
  const ext = path.extname(f).toLowerCase();
  let s;
  try { if (fs.statSync(f).size > 2_000_000) continue; s = fs.readFileSync(f, 'utf8'); } catch { continue; }
  metrics.lines += s.split('\n').length;
  const isSpec = /\.(spec|test)\.[tj]s$/.test(f);
  if (ext === '.ts') metrics.files.ts++; else if (ext === '.html') metrics.files.html++; else if (ext === '.js' || ext === '.mjs') metrics.files.js++; else metrics.files.styles++;
  if (isSpec) metrics.files.spec++;
  if (ext === '.ts') {
    metrics.components += count(s, RX.component); metrics.directives += count(s, RX.directive); metrics.pipes += count(s, RX.pipe);
    metrics.injectables += count(s, RX.injectable); metrics.ngModules += count(s, RX.ngModule);
    metrics.standaloneTrue += count(s, RX.standaloneTrue); metrics.standaloneFalse += count(s, RX.standaloneFalse);
    metrics.signalApis += count(s, RX.signalApis); metrics.decoratorInputs += count(s, RX.inputDec); metrics.decoratorOutputs += count(s, RX.outputDec); metrics.decoratorQueries += count(s, RX.queryDec);
    metrics.constructorInjection += count(s, RX.ctorInject); metrics.injectFunction += count(s, RX.injectFn);
    metrics.onPush += count(s, RX.onPush);
    if (!isSpec) metrics.zoneDependent += count(s, RX.zone);
    metrics.tsIgnore += count(s, RX.tsIgnore); if (!isSpec) metrics.explicitAny += count(s, RX.any);
    findings.entryComponents += count(s, RX.entryComponents);
    findings.routerTestingModule += count(s, RX.routerTesting); findings.httpModule += count(s, RX.httpModule);
    findings.componentFactoryResolver += count(s, RX.cfr); findings.hammerjs += count(s, RX.hammer);
    findings.universalImports += count(s, RX.universal); findings.platformServerRenderModule += count(s, RX.renderModule); findings.commonEngine += count(s, RX.commonEngine);
    for (const m of s.match(RX.legacyMaterial) || []) if (findings.materialLegacyImports.length < 50) findings.materialLegacyImports.push(`${rel(root, f)}: ${m}`);
  }
  if (ext === '.ts' || ext === '.html') { metrics.controlFlowBlocks += count(s, RX.controlFlow); metrics.structuralDirectives += count(s, RX.structural); findings.i18nMarkers += count(s, RX.i18n); }
  if (isSpec) metrics.testSkips += count(s, RX.skip);
  if (ext === '.js' || ext === '.ts') {
    const n = count(s, RX.ngjsModule);
    if (n) { angularjs.angularModuleCalls += n; if (angularjs.files.length < 30) angularjs.files.push(rel(root, f)); }
  }
  if ((ext === '.scss' || ext === '.css') && /@angular\/material/.test(s)) findings.materialThemeFiles++;
  const base = path.basename(f);
  if (/^(webpack|module-federation)\.config\.[cm]?[jt]s$/.test(base) && /ModuleFederationPlugin|withModuleFederation|shareAll|share\(/.test(s)) findings.moduleFederationConfigs.push(rel(root, f));
  if (/^federation\.config\.[cm]?js$/.test(base)) findings.moduleFederationConfigs.push(rel(root, f));
}
for (const f of walk(root, ['.json'], { limit: maxFiles })) if (/federation\.manifest\.json$|mf\.manifest\.json$/.test(f)) findings.federationManifests.push(rel(root, f));
findings.angularModuleCalls = angularjs.files;
findings.localize = '@angular/localize' in deps;

// ---------------------------------------------------------------- ecosystem

const ecosystem = {
  material: pkgInfo('@angular/material'),
  cdk: pkgInfo('@angular/cdk'),
  flexLayout: pkgInfo('@angular/flex-layout'),
  ngrx: allDepNames.filter((n) => n.startsWith('@ngrx/')).map((n) => ({ name: n, ...pkgInfo(n) })),
  ngxs: pkgInfo('@ngxs/store'),
  akita: pkgInfo('@datorama/akita'),
  ssr: {
    angularSsr: pkgInfo('@angular/ssr'),
    universal: allDepNames.filter((n) => n.startsWith('@nguniversal/')),
    platformServer: pkgInfo('@angular/platform-server'),
    express: pkgInfo('express'),
    serverFiles: ['server.ts', 'src/main.server.ts', 'src/server.ts'].filter((f) => exists(path.join(root, f))),
  },
  federation: {
    moduleFederation: pkgInfo('@angular-architects/module-federation'),
    nativeFederation: pkgInfo('@angular-architects/native-federation'),
    nxModuleFederation: pkgInfo('@nx/module-federation'),
    enhanced: pkgInfo('@module-federation/enhanced'),
    configs: findings.moduleFederationConfigs,
    manifests: findings.federationManifests,
  },
  i18n: {
    localize: pkgInfo('@angular/localize'),
    ngxTranslate: pkgInfo('@ngx-translate/core'),
    transloco: pkgInfo('@jsverse/transloco') || pkgInfo('@ngneat/transloco'),
    angularJsonI18n: projects.length ? JSON.stringify(angularJson || {}).includes('"i18n"') : false,
    markers: findings.i18nMarkers,
  },
  lint: {
    tslint: pkgInfo('tslint'), codelyzer: pkgInfo('codelyzer'), tslintJson: exists(path.join(root, 'tslint.json')),
    angularEslint: allDepNames.filter((n) => n.startsWith('@angular-eslint/')),
    eslint: pkgInfo('eslint'),
    eslintConfig: ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', '.eslintrc.json', '.eslintrc.js', '.eslintrc'].filter((f) => exists(path.join(root, f))),
  },
  testing: {
    karma: pkgInfo('karma'), jasmine: pkgInfo('jasmine-core'), jest: pkgInfo('jest'), jestPresetAngular: pkgInfo('jest-preset-angular'),
    vitest: pkgInfo('vitest'), protractor: pkgInfo('protractor'), cypress: pkgInfo('cypress'), playwright: pkgInfo('@playwright/test'),
  },
  nx: { nx: pkgInfo('nx'), nxAngular: pkgInfo('@nx/angular') || pkgInfo('@nrwl/angular'), legacyNrwl: allDepNames.filter((n) => n.startsWith('@nrwl/')) },
  others: allDepNames.filter((n) => /^(ngx-|@ngx-|ng2-|ng-|@ng-|primeng|@progress\/kendo-angular|@ionic\/angular|@sentry\/angular|@auth0\/angular|angular-oauth2-oidc|@azure\/msal-angular|@ng-bootstrap|ngx-bootstrap|@swimlane|@ngneat|@jsverse|@ngrx|@ngxs|@datorama)/.test(n) && !n.startsWith('@angular/')),
};

// ---------------------------------------------------------------- repo, CI, registries, patches

const git = gitStatus(root);
const branch = git.isRepo ? run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, timeoutMs: 20000 }).stdout.trim() : null;
const pm = detectPackageManager(root);
const ci = ['.github/workflows', '.gitlab-ci.yml', 'azure-pipelines.yml', 'Jenkinsfile', '.circleci/config.yml', 'bitbucket-pipelines.yml', '.travis.yml', 'cloudbuild.yaml']
  .filter((f) => exists(path.join(root, f)));
const npmrc = readText(path.join(root, '.npmrc')) + '\n' + readText(path.join(root, '.yarnrc.yml')) + '\n' + readText(path.join(root, '.yarnrc'));
const registries = [...new Set((npmrc.match(/registry\s*[=:]\s*["']?([^\s"']+)/gi) || []).map((l) => l.replace(/^.*registry\s*[=:]\s*["']?/i, '')))];
const patches = exists(path.join(root, 'patches')) ? fs.readdirSync(path.join(root, 'patches')).filter((f) => /\.patch$/.test(f)) : [];
const overrides = { overrides: pkg.overrides || null, resolutions: pkg.resolutions || null, pnpmOverrides: pkg.pnpm?.overrides || null };
const postinstall = pkg.scripts?.postinstall || null;
const scripts = pkg.scripts || {};

// ---------------------------------------------------------------- risk

const startMajor = currentMajor; // null for AngularJS only: there are no hops to run
const hasAngularjs = !!(angularjs.angularPackage || angularjs.angularModuleCalls);
if (startMajor == null) addRisk(...(hasAngularjs ? [60, 'AngularJS only: no Angular side yet'] : [5, 'no @angular/core or angular package found']));
if (angularjs.angularPackage || angularjs.angularModuleCalls) addRisk(30, `AngularJS code present (${angularjs.angularModuleCalls} angular.module calls)`);
if (startMajor && startMajor < (versions.latestMajor || 22)) {
  const hops = (versions.latestMajor || 22) - startMajor - (startMajor < 3 ? 1 : 0);
  addRisk(Math.min(hops * 3, 45), `${hops} major hops to latest`);
}
if (startMajor && startMajor <= 8) addRisk(15, 'pre-Ivy start (View Engine, ngcc era)');
if (projects.length > 5) addRisk(Math.min(projects.length, 20), `${projects.length} projects in workspace`);
if (builderFlags.customWebpack) addRisk(10, 'custom webpack builder');
if (ecosystem.federation.moduleFederation || ecosystem.federation.nativeFederation || findings.moduleFederationConfigs.length) addRisk(20, 'module/native federation (shared singletons across repos)');
if (ecosystem.ssr.universal.length) addRisk(12, '@nguniversal packages (move to @angular/ssr at v17)');
else if (ecosystem.ssr.angularSsr || ecosystem.ssr.platformServer) addRisk(8, 'SSR (render smoke test required each hop)');
if (findings.materialLegacyImports.length) addRisk(10, 'Material legacy-* imports (removed in v17)');
else if (ecosystem.material && (ecosystem.material.major || 0) < 15) addRisk(10, 'Material < 15 (MDC transition ahead)');
if (ecosystem.lint.tslint || ecosystem.lint.tslintJson) addRisk(5, 'TSLint still in use');
if (builderFlags.protractor) addRisk(5, 'Protractor e2e (removed from CLI 19)');
if (ecosystem.flexLayout) addRisk(5, '@angular/flex-layout (deprecated, no new majors)');
if (publishableLibs.length) addRisk(8, `${publishableLibs.length} publishable libraries (peer ranges, partial compilation)`);
if (patches.length) addRisk(5, `${patches.length} patch-package patches`);
if (ecosystem.others.length > 15) addRisk(10, `${ecosystem.others.length} Angular ecosystem third-party packages`);
if (metrics.zoneDependent > 50) addRisk(3, 'zone-dependent code (matters for zoneless and OnPush)');
if (angularVersionsMismatch.length) addRisk(8, `mixed @angular/* majors: ${angularVersionsMismatch.map(([n, m]) => `${n}@${m}`).join(', ')}`);
if (!git.isRepo) addRisk(20, 'not a git repository (no rollback)');
if (pm.conflict) addRisk(5, `several lockfiles: ${pm.lockfiles.join(', ')}`);
if (metrics.lines > 200000) addRisk(10, `${metrics.lines} lines of code`);
const level = risk >= 70 ? 'high' : risk >= 35 ? 'medium' : 'low';

const playbook = angularjs.angularPackage || angularjs.angularModuleCalls ? 'angularjs-to-angular'
  : (ecosystem.federation.moduleFederation || ecosystem.federation.nativeFederation || findings.moduleFederationConfigs.length) ? 'micro-frontends'
    : workspaceType === 'nx' ? 'nx-monorepo'
      : publishableLibs.length && !projects.some((p) => p.type === 'application') ? 'library-author'
        : (projects.length > 3 || ecosystem.others.length > 10 || ecosystem.ssr.angularSsr || ecosystem.ssr.universal.length || publishableLibs.length || ecosystem.ngrx.length || metrics.lines > 50000 || ci.length > 0 && projects.length > 1) ? 'enterprise-app'
          : 'small-app';

const declarations = metrics.components + metrics.directives + metrics.pipes;
const profile = {
  generatedAt: nowIso(),
  root,
  packageName: pkg.name || null,
  start: { angularMajor: startMajor, angularjs: hasAngularjs },
  angular, angularVersionsMismatch, angularjs, node, tooling,
  packageManager: pm,
  workspace: { type: workspaceType, configFile: angularJsonPath ? rel(root, angularJsonPath) : null, nx: !!nxJson, lerna: lernaJson, pnpmWorkspace, projects, builders, builderFlags, libraries: libraries.map((l) => l.name), publishableLibs },
  ecosystem, findings, metrics,
  ratios: {
    standalone: declarations ? +((currentMajor >= 19 ? declarations - metrics.standaloneFalse : metrics.standaloneTrue) / declarations).toFixed(2) : 0, // default from v19
    controlFlow: metrics.controlFlowBlocks + metrics.structuralDirectives ? +(metrics.controlFlowBlocks / (metrics.controlFlowBlocks + metrics.structuralDirectives)).toFixed(2) : 0,
  },
  repo: { git: git.isRepo, clean: git.clean, dirtyFiles: git.files?.slice(0, 50) || [], branch, ci, registries, patches, overrides, postinstall, scripts },
  risk: { score: risk, level, reasons },
  suggestedPlaybook: playbook,
};

migrationDir(root);
writeJson(path.join(root, '.migration', 'profile.json'), profile);
saveState(root, { profileAt: profile.generatedAt, startMajor });
appendLog(root, `detect: Angular ${startMajor ?? 'n/a'}${profile.start.angularjs ? ' + AngularJS' : ''}, ${workspaceType}, ${projects.length} projects, risk ${risk} (${level}), playbook ${playbook}`);

if (!args.quiet) {
  const ng = angular.core ? `${angular.core.installed || angular.core.declared}${angular.core.installed ? '' : ' (declared, node_modules missing)'}` : 'none';
  console.log(`Angular core: ${ng}${profile.start.angularjs ? ` | AngularJS: ${angularjs.angularPackage?.declared || 'code only'}` : ''}`);
  console.log(`Workspace: ${workspaceType}, ${projects.length} project(s), package manager ${pm.name}${pm.lockfile ? ` (${pm.lockfile})` : ' (no lockfile)'}`);
  console.log(`Node ${process.versions.node}${node.satisfiesCurrentAngular === false ? ' — outside the range for the current Angular version' : ''}; TypeScript ${tooling.typescript?.installed || tooling.typescript?.declared || 'n/a'}; RxJS ${tooling.rxjs?.installed || tooling.rxjs?.declared || 'n/a'}`);
  console.log(`Builders: ${Object.keys(builders).join(', ') || 'none found'}`);
  const eco = [ecosystem.material && `Material ${ecosystem.material.major}`, ecosystem.ngrx.length && 'NgRx', (ecosystem.ssr.angularSsr || ecosystem.ssr.universal.length) && 'SSR', (ecosystem.federation.moduleFederation || ecosystem.federation.nativeFederation || findings.moduleFederationConfigs.length) && 'federation', (ecosystem.lint.tslint || ecosystem.lint.tslintJson) && 'TSLint', builderFlags.protractor && 'Protractor'].filter(Boolean);
  console.log(`Ecosystem: ${eco.join(', ') || 'nothing special'}`);
  console.log(`Code: ${metrics.files.ts} ts, ${metrics.files.html} html, ${metrics.lines} lines, ${metrics.components} components, standalone ratio ${profile.ratios.standalone}, control-flow ratio ${profile.ratios.controlFlow}`);
  console.log(`Git: ${git.isRepo ? (git.clean ? `clean on ${branch}` : `DIRTY (${git.files.length} files) on ${branch}`) : 'not a repository'}`);
  console.log(`Risk: ${risk} (${level})`);
  for (const r of reasons) console.log(`  ${r}`);
  console.log(`Suggested playbook: ${playbook}`);
  console.log('Wrote .migration/profile.json');
}
