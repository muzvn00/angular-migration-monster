#!/usr/bin/env node
// Rebuilds data/versions.json, data/update-guide.json and data/hops.json from official sources,
// and refreshes the generated block of every references/hops/*.md file.
// For maintainers. Needs Node 18+ (global fetch) and network access. Never executes downloaded code.

import fs from 'node:fs';
import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, readText, exists, DATA_DIR, SKILL_ROOT,
  parseVersion, compareVersions, hopPath, nowIso, stripJsonComments,
} from './lib/common.mjs';

const HELP = `
Usage: node scripts/refresh-data.mjs [--cache <dir>] [--offline] [--no-hops-md] [--max-major <N>]

Fetches, from official sources only:
  - angular.dev/reference/versions and /reference/releases (Node, TypeScript, RxJS, support dates)
  - the npm registry (versions, engines, peerDependencies)
  - unpkg: migrations.json / migration-collection.json / collection.json of each major's latest patch
  - angular/angular adev/src/app/features/update/recommendations.ts (update guide data)
  - nx.dev Nx and Angular version matrix
Writes data/versions.json, data/update-guide.json, data/hops.json (curated fields are kept)
and the GENERATED block of references/hops/*.md (hand-written text outside the block is kept).

  --cache <dir>   keep downloads in <dir> and reuse them (useful while editing this script)
  --offline       use only the cache
  --no-hops-md    do not touch references/hops/*.md
`;

const args = parseArgs(process.argv.slice(2), ['offline', 'no-hops-md', 'help']);
if (args.help) printHelpAndExit(HELP);
if (typeof fetch !== 'function') fail('refresh-data.mjs needs Node 18 or newer (global fetch).');

const CACHE = args.cache ? path.resolve(String(args.cache)) : null;
if (CACHE) fs.mkdirSync(CACHE, { recursive: true });
const sources = new Set();

// ---------------------------------------------------------------- fetching

async function get(url, { json = false, optional = false } = {}) {
  sources.add(url.replace(/@[\d.]+\//, '@<version>/'));
  const key = CACHE ? path.join(CACHE, url.replace(/[^a-z0-9.]+/gi, '_').slice(0, 180)) : null;
  if (key && exists(key)) {
    const t = fs.readFileSync(key, 'utf8');
    if (t === '__404__') return null;
    return json ? JSON.parse(stripJsonComments(t)) : t;
  }
  if (args.offline) { if (optional) return null; fail(`offline and not cached: ${url}`); }
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'angular-migration-monster-refresh' } });
      if (res.status === 404) { if (key) fs.writeFileSync(key, '__404__'); if (optional) return null; throw new Error('404'); }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const t = await res.text();
      if (key) fs.writeFileSync(key, t);
      return json ? JSON.parse(stripJsonComments(t)) : t;
    } catch (e) {
      lastErr = e;
      if (String(e.message) === '404') break;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  if (optional) return null;
  fail(`cannot fetch ${url}: ${lastErr?.message}`);
}

const npmDocs = {};
async function npm(pkg) {
  if (!npmDocs[pkg]) npmDocs[pkg] = await get(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}`, { json: true });
  return npmDocs[pkg];
}

function latestPerMajor(doc) {
  const out = {};
  for (const v of Object.keys(doc.versions || {})) {
    const p = parseVersion(v);
    if (!p || p.pre) continue;
    if (!out[p.major] || compareVersions(v, out[p.major]) > 0) out[p.major] = v;
  }
  return out;
}

// ---------------------------------------------------------------- HTML tables

function decode(s) {
  return s.replace(/<[^>]+>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function tables(html) {
  const out = [];
  for (const t of html.match(/<table[\s\S]*?<\/table>/g) || []) {
    const rows = (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map((r) => (r.match(/<t[hd][^>]*>[\s\S]*?<\/t[hd]>/g) || []).map(decode));
    out.push({ header: rows[0] || [], rows: rows.slice(1) });
  }
  return out;
}

// ---------------------------------------------------------------- recommendations.ts parser

/**
 * Parses the RECOMMENDATIONS array literal with a small tokenizer: strings, numbers, booleans,
 * enum member references, string concatenation and comments. No eval.
 */
function parseRecommendations(src) {
  const enumMatch = src.match(/enum\s+ApplicationComplexity\s*\{([\s\S]*?)\}/);
  const levels = {};
  if (enumMatch) for (const m of enumMatch[1].matchAll(/(\w+)\s*=\s*(\d+)/g)) levels[m[1]] = Number(m[2]);
  const decl = src.search(/export\s+const\s+RECOMMENDATIONS/);
  // Skip the type annotation (`: Step[]`): the array literal starts after the `=`.
  const start = decl < 0 ? -1 : src.indexOf('[', src.indexOf('=', decl));
  if (start < 0) throw new Error('RECOMMENDATIONS array not found');
  let i = start;

  const ws = () => {
    for (;;) {
      while (/\s/.test(src[i])) i++;
      if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (src.startsWith('/*', i)) { i = src.indexOf('*/', i) + 2; continue; }
      break;
    }
  };
  const str = () => {
    const q = src[i++];
    let s = '';
    while (src[i] !== q) {
      if (i >= src.length) throw new Error('unterminated string');
      if (src[i] === '\\') {
        const n = src[i + 1];
        s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        i += 2;
        continue;
      }
      s += src[i++];
    }
    i++;
    return s;
  };
  const value = () => {
    ws();
    let v;
    const c = src[i];
    if (c === '{') v = obj();
    else if (c === '[') v = arr();
    else if (c === "'" || c === '"' || c === '`') v = str();
    else if (/[-\d]/.test(c)) { const m = src.slice(i).match(/^-?\d+(\.\d+)?/); i += m[0].length; v = Number(m[0]); }
    else {
      const m = src.slice(i).match(/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*/);
      if (!m) throw new Error(`unexpected token at ${i}: ${src.slice(i, i + 30)}`);
      i += m[0].length;
      if (m[0] === 'true') v = true; else if (m[0] === 'false') v = false; else if (m[0] === 'null') v = null;
      else if (m[0].startsWith('ApplicationComplexity.')) v = levels[m[0].split('.')[1]];
      else throw new Error(`unknown identifier ${m[0]}`);
    }
    ws();
    while (src[i] === '+') { i++; const r = value(); v = String(v) + String(r); ws(); }
    return v;
  };
  const obj = () => {
    i++;
    const o = {};
    for (;;) {
      ws();
      if (src[i] === '}') { i++; return o; }
      let key;
      if (src[i] === "'" || src[i] === '"') key = str();
      else { const m = src.slice(i).match(/^[A-Za-z_$][\w$]*/); key = m[0]; i += key.length; }
      ws(); if (src[i] !== ':') throw new Error(`expected : at ${i}`); i++;
      o[key] = value();
      ws(); if (src[i] === ',') i++;
    }
  };
  const arr = () => {
    i++;
    const a = [];
    for (;;) {
      ws();
      if (src[i] === ']') { i++; return a; }
      a.push(value());
      ws(); if (src[i] === ',') i++;
    }
  };
  return arr();
}

const LEVEL_NAMES = { 1: 'basic', 2: 'medium', 3: 'advanced' };

/** Same rules as adev update.component.ts showUpdatePath(), at the "advanced" level (everything). */
function classify(steps, fromMajor, toMajor) {
  const from = fromMajor * 100, to = toMajor * 100;
  const out = { before: [], during: [], after: [] };
  for (const s of steps) {
    if (!(s.necessaryAsOf > from)) continue;
    if (s.possibleIn <= from && s.necessaryAsOf >= from) out.before.push(s.id);
    else if (s.possibleIn > from && s.necessaryAsOf <= to) out.during.push(s.id);
    else if (s.possibleIn <= to) out.after.push(s.id);
  }
  return out;
}

// ---------------------------------------------------------------- migrations

function migrationList(json, fromMajor, toMajor) {
  if (!json || !json.schematics) return [];
  const out = [];
  for (const [name, s] of Object.entries(json.schematics)) {
    const major = parseInt(String(s.version), 10);
    if (!(major > fromMajor && major <= toMajor)) continue;
    out.push({ name, version: String(s.version), optional: !!s.optional, description: (s.description || '').replace(/\s+/g, ' ').trim() });
  }
  return out;
}

// ---------------------------------------------------------------- main

const versionsHtml = await get('https://angular.dev/reference/versions');
const releasesHtml = await get('https://angular.dev/reference/releases');
const nxHtml = await get('https://nx.dev/docs/technologies/angular/guides/angular-nx-version-matrix', { optional: true });
const recsSrc = await get('https://raw.githubusercontent.com/angular/angular/main/adev/src/app/features/update/recommendations.ts');
const recsCommit = await get('https://api.github.com/repos/angular/angular/commits?path=adev/src/app/features/update/recommendations.ts&per_page=1', { json: true, optional: true });

// Compatibility table (docs).
const compat = [];
for (const t of tables(versionsHtml)) {
  const h = t.header.map((x) => x.toLowerCase());
  if (h[0] !== 'angular' || !h.includes('typescript')) continue;
  const hasCli = h[1] === 'angular cli';
  for (const r of t.rows) {
    compat.push({
      angular: r[0], cli: hasCli ? r[1] : null,
      node: r[hasCli ? 2 : 1], typescript: r[hasCli ? 3 : 2], rxjs: r[hasCli ? 4 : 3],
    });
  }
}
if (compat.length < 20) fail(`versions table parse looks wrong (${compat.length} rows)`);
const firstMajorIn = (cell) => Number(String(cell).match(/\d+/)[0]);

// Support table (docs).
const support = [];
for (const t of tables(releasesHtml)) {
  const h = t.header.map((x) => x.toLowerCase());
  if (h[0] === 'version' && h.includes('status')) for (const r of t.rows) support.push(Object.fromEntries(h.map((k, idx) => [k.replace(/\s+/g, '_'), r[idx]])));
}
const schedule = [];
for (const t of tables(releasesHtml)) {
  const h = t.header.map((x) => x.toLowerCase());
  if (h.length === 2 && h[0] === 'version' && h[1] === 'date') for (const r of t.rows) schedule.push({ version: r[0], date: r[1] });
}
const relText = decode(releasesHtml);
const unsupportedNote = (relText.match(/Angular versions v2 to v\d+ are no longer supported\./) || [null])[0];

// Nx matrix (docs).
const nxMatrix = [];
if (nxHtml) for (const t of tables(nxHtml)) {
  const h = t.header.map((x) => x.toLowerCase());
  if (h[0] === 'angular version' && h[1]?.startsWith('nx version')) for (const r of t.rows) nxMatrix.push({ angular: r[0], nxRecommended: r[1], nxRange: r[2] });
}

// npm.
const core = await npm('@angular/core');
const cli = await npm('@angular/cli');
const compilerCli = await npm('@angular/compiler-cli');
const material = await npm('@angular/material');
const ngrx = await npm('@ngrx/store');
const schematicsAngular = await npm('@schematics/angular');
const coreLatest = latestPerMajor(core);
const cliLatest = latestPerMajor(cli);
const ccLatest = latestPerMajor(compilerCli);
const matLatest = latestPerMajor(material);
const ngrxLatest = latestPerMajor(ngrx);
const saLatest = latestPerMajor(schematicsAngular);
const latestMajor = parseVersion(core['dist-tags'].latest).major;
const maxMajor = args['max-major'] ? Number(args['max-major']) : latestMajor;

const majors = {};
for (const m of Object.keys(coreLatest).map(Number).filter((m) => m >= 2 && m <= maxMajor).sort((a, b) => a - b)) {
  const v = coreLatest[m];
  const rows = compat.filter((r) => firstMajorIn(r.angular) === m);
  const pv = core.versions[v];
  const cc = ccLatest[m] ? compilerCli.versions[ccLatest[m]] : null;
  majors[m] = {
    latest: v,
    released: core.time?.[`${m}.0.0`]?.slice(0, 10) || null,
    docs: rows, // one row per minor range, newest first, from angular.dev/reference/versions
    node: rows[0]?.node || null,
    typescript: rows[0]?.typescript || null,
    rxjs: rows[0]?.rxjs || null,
    npm: {
      coreEngines: pv.engines?.node || null,
      cliEngines: cliLatest[m] ? cli.versions[cliLatest[m]].engines?.node || null : null,
      typescriptPeer: cc?.peerDependencies?.typescript || null,
      rxjsPeer: pv.peerDependencies?.rxjs || null,
      zonejsPeer: pv.peerDependencies?.['zone.js'] || null,
      tslibPeer: pv.peerDependencies?.tslib || null,
    },
    cli: m >= 6 && cliLatest[m] ? cliLatest[m] : null,
    cliForOldAngular: m < 9 ? rows[0]?.cli || null : null,
    material: matLatest[m] || null,
    ngrxStore: ngrxLatest[m] || null,
    nx: nxMatrix.filter((r) => firstMajorIn(r.angular) === m),
  };
}

// Update guide steps.
const rawSteps = parseRecommendations(recsSrc);
const steps = rawSteps.map((s) => ({
  id: s.step,
  action: s.action,
  possibleIn: s.possibleIn,
  necessaryAsOf: s.necessaryAsOf,
  level: LEVEL_NAMES[s.level] || String(s.level),
  ...(s.material !== undefined ? { material: s.material } : {}),
  ...(s.ngUpgrade !== undefined ? { ngUpgrade: s.ngUpgrade } : {}),
  ...(s.windows !== undefined ? { windows: s.windows } : {}),
  ...(s.pwa !== undefined ? { pwa: s.pwa } : {}),
  ...(s.angularCLI !== undefined ? { angularCLI: s.angularCLI } : {}),
}));
const dupIds = steps.map((s) => s.id).filter((id, idx, a) => a.indexOf(id) !== idx);
const commit = Array.isArray(recsCommit) && recsCommit[0] ? { sha: recsCommit[0].sha, date: recsCommit[0].commit?.committer?.date } : null;

writeJson(path.join(DATA_DIR, 'update-guide.json'), {
  generatedAt: nowIso(),
  source: {
    repo: 'angular/angular',
    path: 'adev/src/app/features/update/recommendations.ts',
    commit,
    license: 'MIT (angular/angular). Step text is reproduced verbatim from upstream.',
    filterRules: 'Hop classification copies adev update.component.ts showUpdatePath(): before = possibleIn <= from && necessaryAsOf >= from; during = possibleIn > from && necessaryAsOf <= to; after = possibleIn <= to; only steps with necessaryAsOf > from. Steps flagged material/ngUpgrade/windows/pwa apply only when that option matches.',
  },
  note: dupIds.length ? `Upstream reuses some ids (${[...new Set(dupIds)].join(', ')}); checklists key items by id + possibleIn.` : undefined,
  count: steps.length,
  steps,
});

// Hops.
const allMajors = Object.keys(majors).map(Number);
const hopsFile = path.join(DATA_DIR, 'hops.json');
const prev = readJson(hopsFile, { hops: {} });
const hops = {};
for (const h of hopPath(Math.min(...allMajors), maxMajor)) {
  const to = h.to, from = h.from;
  const coreMig = to >= 8 && coreLatest[to] ? await get(`https://unpkg.com/@angular/core@${coreLatest[to]}/schematics/migrations.json`, { json: true, optional: true }) : null;
  const cliMig = to >= 6 && saLatest[to] ? await get(`https://unpkg.com/@schematics/angular@${saLatest[to]}/migrations/migration-collection.json`, { json: true, optional: true }) : null;
  const matMig = to >= 6 && matLatest[to] ? await get(`https://unpkg.com/@angular/material@${matLatest[to]}/schematics/migration.json`, { json: true, optional: true }) : null;
  const ngrxMig = to >= 6 && ngrxLatest[to] ? await get(`https://unpkg.com/@ngrx/store@${ngrxLatest[to]}/migrations/migration.json`, { json: true, optional: true }) : null;
  const t = majors[to];
  const keyed = steps.map((s) => ({ ...s, id: dupIds.includes(s.id) ? `${s.id}@${s.possibleIn}` : s.id }));
  const guide = classify(keyed, from, to);

  let commands;
  if (to <= 5) {
    const range = to === 4 ? '^4.0.0' : '^5.0.0';
    const extra = to === 4 ? "typescript@'>=2.1.0 <2.4.0'" : 'typescript@2.4.2 rxjs@^5.5.2';
    commands = [{
      kind: 'install',
      note: 'Before Angular CLI 6 there is no ng update. Install the Angular packages your project already uses at the new version, as the update guide shows.',
      command: `<pm add> @angular/{animations,common,compiler,compiler-cli,core,forms,http,platform-browser,platform-browser-dynamic,platform-server,router}@${range} ${extra}`,
    }];
  } else {
    const createCommits = to >= 9 ? ' --create-commits' : '';
    commands = [{ kind: 'ng-update', command: `ng update @angular/core@${to} @angular/cli@${to}${createCommits}` }];
    if (to >= 6) commands.push({ kind: 'ng-update', when: 'material', command: `ng update @angular/material@${to}${createCommits}` });
    if (to >= 14) commands.push({ kind: 'nx-migrate', when: 'nx', command: 'nx migrate <nx version that supports Angular ' + to + ', see generated.nx> && <pm install> && nx migrate --run-migrations --create-commits' });
  }

  const curated = prev.hops?.[h.id]?.curated || { risks: [], notes: [], hints: {} };
  hops[h.id] = {
    from, to,
    generated: {
      requirements: {
        node: t.node, typescript: t.typescript, rxjs: t.rxjs,
        zonejs: t.npm.zonejsPeer, tslib: t.npm.tslibPeer,
        nodeEnginesNpm: t.npm.coreEngines, typescriptPeerNpm: t.npm.typescriptPeer,
        cli: t.cli || t.cliForOldAngular,
      },
      targetVersions: { core: t.latest, cli: t.cli, material: t.material, ngrxStore: t.ngrxStore },
      nx: t.nx,
      commands,
      automaticMigrations: {
        '@angular/core': migrationList(coreMig, from, to),
        '@schematics/angular (via @angular/cli)': migrationList(cliMig, from, to),
        '@angular/material': migrationList(matMig, from, to),
        '@ngrx/store': migrationList(ngrxMig, from, to),
      },
      updateGuide: guide,
    },
    curated,
  };
}

writeJson(hopsFile, {
  generatedAt: nowIso(),
  note: 'generated.* is rebuilt by scripts/refresh-data.mjs. curated.* is hand-maintained and kept on refresh.',
  hops,
});

writeJson(path.join(DATA_DIR, 'versions.json'), {
  generatedAt: nowIso(),
  latest: core['dist-tags'].latest,
  latestMajor,
  next: core['dist-tags'].next || null,
  ltsTags: Object.fromEntries(Object.entries(core['dist-tags']).filter(([k]) => /lts/.test(k))),
  support, schedule, unsupportedNote,
  releaseCadence: (relText.match(/A major release every \d+ months/) || [null])[0],
  compat,
  majors,
  nxMatrix,
  sources: [...sources].filter((s) => !s.includes('unpkg.com')).concat(['https://unpkg.com/<package>@<version>/... (migrations.json, migration-collection.json)']),
});

// ---------------------------------------------------------------- hop markdown

function hints(action) {
  const spans = [...action.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  return [...new Set(spans.filter((s) => s.length >= 4 && !/^(ng|npm|yarn|pnpm|npx|nx|node) /.test(s) && /^[@A-Za-z_$*.<][\w$@/.:*<>()\-'" ,=[\]]*$/.test(s)))].slice(0, 4);
}

function cell(s) { return String(s ?? 'n/a').replace(/\|/g, '\\|'); }

function renderGenerated(id, hop) {
  const g = hop.generated;
  const byId = Object.fromEntries(steps.map((s) => [dupIds.includes(s.id) ? `${s.id}@${s.possibleIn}` : s.id, s]));
  const lines = [];
  lines.push('<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->');
  lines.push('');
  lines.push('### Requirements');
  lines.push('');
  lines.push('| | Range | Source |');
  lines.push('|---|---|---|');
  lines.push(`| Node.js | ${cell(g.requirements.node)} | angular.dev/reference/versions (npm engines: ${cell(g.requirements.nodeEnginesNpm)}) |`);
  lines.push(`| TypeScript | ${cell(g.requirements.typescript)} | angular.dev/reference/versions (compiler-cli peer: ${cell(g.requirements.typescriptPeerNpm)}) |`);
  lines.push(`| RxJS | ${cell(g.requirements.rxjs)} | angular.dev/reference/versions |`);
  lines.push(`| zone.js | ${cell(g.requirements.zonejs)} | @angular/core peerDependencies |`);
  if (g.requirements.tslib) lines.push(`| tslib | ${cell(g.requirements.tslib)} | @angular/core peerDependencies |`);
  lines.push(`| Angular CLI | ${cell(g.requirements.cli)} | npm / versions table |`);
  lines.push('');
  lines.push(`Latest patches: core ${cell(g.targetVersions.core)}, cli ${cell(g.targetVersions.cli)}, material ${cell(g.targetVersions.material)}, @ngrx/store ${cell(g.targetVersions.ngrxStore)}.`);
  if (g.nx?.length) lines.push(`Nx for Angular ${hop.to}: ${g.nx.map((r) => `${r.angular} → ${r.nxRange} (recommended ${r.nxRecommended})`).join('; ')}.`);
  lines.push('');
  lines.push('### Commands');
  lines.push('');
  for (const c of g.commands) lines.push(`- ${c.when ? `(${c.when}) ` : ''}\`${c.command}\`${c.note ? ` — ${c.note}` : ''}`);
  lines.push('');
  lines.push('### Automatic migrations shipped with the update');
  lines.push('');
  let any = false;
  for (const [pkg, list] of Object.entries(g.automaticMigrations)) {
    if (!list.length) continue;
    any = true;
    lines.push(`**${pkg}**`);
    lines.push('');
    for (const m of list) lines.push(`- \`${m.name}\` (${m.version}${m.optional ? ', optional: run only with approval' : ''}) — ${m.description}`);
    lines.push('');
  }
  if (!any) lines.push('None published in migrations.json for this hop (before v8 the packages shipped no core migrations).\n');
  lines.push('### Update guide checklist');
  lines.push('');
  lines.push(`From angular.dev/update-guide data (${steps.length} steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].`);
  for (const phase of ['before', 'during', 'after']) {
    const ids = g.updateGuide[phase];
    lines.push('');
    lines.push(`#### ${phase[0].toUpperCase() + phase.slice(1)} the update (${ids.length})`);
    lines.push('');
    if (!ids.length) { lines.push('- none'); continue; }
    for (const sid of ids) {
      const s = byId[sid];
      const cond = [s.material ? '[material]' : '', s.ngUpgrade ? '[ngUpgrade]' : '', s.windows === true ? '[windows]' : '', s.windows === false ? '[non-windows]' : '', s.pwa ? '[pwa]' : ''].filter(Boolean).join(' ');
      const curatedHint = hop.curated?.hints?.[sid];
      const h = curatedHint ? [curatedHint] : hints(s.action);
      const text = s.action.replace(/\s*\n\s*/g, ' ').trim();
      lines.push(`- **${sid}** (${s.level}) ${cond} ${text}${h.length ? ` _Search:_ ${h.map((x) => '`' + x.replace(/`/g, '') + '`').join(', ')}` : ''}`.replace(/\s+\n/g, '\n'));
    }
  }
  lines.push('');
  lines.push('<!-- GENERATED:END -->');
  return lines.join('\n');
}

if (!args['no-hops-md']) {
  const hopsDir = path.join(SKILL_ROOT, 'references', 'hops');
  const template = readText(path.join(hopsDir, '_template.md'));
  let created = 0, updated = 0;
  for (const [id, hop] of Object.entries(hops)) {
    const file = path.join(hopsDir, `${id}.md`);
    let md = exists(file) ? readText(file) : template.replace(/\{\{FROM\}\}/g, hop.from).replace(/\{\{TO\}\}/g, hop.to);
    if (!md) { md = `# Angular v${hop.from} to v${hop.to}\n\n<!-- GENERATED:START -->\n<!-- GENERATED:END -->\n`; }
    const block = renderGenerated(id, hop);
    const re = /<!-- GENERATED:START[\s\S]*?<!-- GENERATED:END -->/;
    md = re.test(md) ? md.replace(re, () => block) : md + '\n' + block + '\n';
    if (!exists(file)) created++; else updated++;
    fs.writeFileSync(file, md);
  }
  console.log(`hops md: ${created} created, ${updated} updated`);
}

console.log(`versions.json: latest ${core['dist-tags'].latest}, ${Object.keys(majors).length} majors, ${compat.length} compat rows, ${support.length} support rows, ${nxMatrix.length} nx rows`);
console.log(`update-guide.json: ${steps.length} steps${commit ? ` @ ${commit.sha.slice(0, 8)}` : ''}`);
console.log(`hops.json: ${Object.keys(hops).length} hops`);
