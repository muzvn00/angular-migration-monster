// Builds the per-hop checklist used by plan.mjs and coverage.mjs.
// Sources: data/update-guide.json (official), data/hops.json (automatic migrations + curated items)
// and project-specific items derived from .migration/profile.json.

import { satisfies } from './common.mjs';

/** Which update-guide options apply to this project, as the update guide UI asks. */
export function projectOptions(profile) {
  const deps = new Set(profile?.angular?.packages || []);
  const eco = profile?.ecosystem || {};
  return {
    material: !!(eco.material || eco.cdk),
    ngUpgrade: !!(profile?.angularjs?.upgrade || profile?.start?.angularjs),
    windows: process.platform === 'win32',
    pwa: deps.has('@angular/service-worker') || deps.has('@angular/pwa'),
  };
}

function conditionResult(step, opts) {
  // Mirrors adev update.component.ts: skip when the step needs an option that is off,
  // or needs the option to be off while it is on.
  for (const k of ['material', 'ngUpgrade', 'windows', 'pwa']) {
    if (step[k] === true && !opts[k]) return `needs ${k}, which this project does not use`;
    if (step[k] === false && opts[k]) return `applies only when not using ${k}`;
  }
  return null;
}

/** Project-specific items the update guide does not list but this skill requires. */
export function projectItems(hop, profile) {
  const items = [];
  const add = (key, text, why) => items.push({ key: `skill:${key}`, source: 'skill', phase: 'during', text, why });
  const eco = profile?.ecosystem || {};
  const f = profile?.findings || {};
  const b = profile?.workspace?.builderFlags || {};
  const to = hop.to;

  add('node-typescript', `Node and TypeScript satisfy the v${to} ranges in this hop file (node: ${hop.generated.requirements.node}; typescript: ${hop.generated.requirements.typescript}).`, 'version gate');
  add('angular-packages-aligned', `Every @angular/* package (except Material/CDK, which follow their own command) is on ${to}.x and the lockfile is committed.`, 'mixed majors break the compiler');
  add('known-problems', `\`diagnose.mjs --scan --hop ${to}\` was run before the update, and every problem it lists is handled or ruled out.`, 'failures other projects reported on this hop');
  const isNx = profile.workspace?.type === 'nx';
  if (eco.material || eco.cdk) add('material', `@angular/material and @angular/cdk ${isNx ? `at ${to}.x in package.json before the install, their migrations run,` : `updated with \`ng update ${eco.material ? '@angular/material' : '@angular/cdk'}@${to}\``} and the Material gate (theme build, visual spot check) passes.`, 'Material tracks Angular majors');
  if (eco.ngrx?.length) add('ngrx', `@ngrx/* moved to ${to}.x ${isNx ? 'in the same `nx migrate` as core' : `with \`ng update @ngrx/store@${to}\`, where the plan puts it: after core and Material, or in the core command`}; if that major is not published yet, stop and ask.`, 'NgRx majors track Angular majors');
  if (eco.lint?.angularEslint?.length && to >= 12) add('angular-eslint', `angular-eslint moved to ${to}.x in the same \`${isNx ? 'nx migrate' : 'ng update'}\` command as core.`, 'angular-eslint tracks Angular majors');
  if (eco.nx?.nx || profile?.workspace?.nx) add('nx', `Nx moved to a version whose matrix row supports Angular ${to} (see this hop file) via nx migrate; migrations.json reviewed and run.`, 'Nx pins Angular ranges');
  if (to === 9) add('ivy-ngcc', 'Ivy enabled; ngcc runs (postinstall or CLI) and all third-party libraries compile under Ivy.', 'View Engine to Ivy');
  if (to === 13 && (profile?.workspace?.publishableLibs || []).length) add('partial-compilation', 'Publishable libraries build with "compilationMode": "partial" (CLI migration update-libraries-v13) and consumers build against the output.', 'View Engine libraries are gone from v13');
  if (to === 16) add('no-view-engine-libs', 'No dependency still ships View Engine only code: ngcc is removed in v16.', 'ngcc removed in 16.0.0');
  if (to === 17 && (eco.ssr?.universal || []).length) add('universal-to-ssr', 'All @nguniversal/* packages replaced by @angular/ssr (CLI migrations replace-nguniversal-builders and replace-nguniversal-engines) and the SSR render smoke test passes.', '@nguniversal stopped at 16.2');
  if (to === 17 && (f.materialLegacyImports || []).length) add('material-legacy-gone', 'No import from @angular/material/legacy-* remains: those entry points are not in Material 17. Run the MDC migration on v15 or v16 first.', 'legacy entry points exist only in 15.x and 16.x');
  if (to === 19 && b.protractor) add('protractor-gone', 'Protractor replaced (Cypress, Playwright, WebdriverIO or other) before or during this hop: the CLI removed the Protractor builder in 19.0.0.', 'CLI 19.0.0 removed Protractor');
  if ((eco.ssr?.angularSsr || eco.ssr?.platformServer || (eco.ssr?.universal || []).length) && to >= 19) add('ssr-host-validation', 'SSR allowedHosts / trustProxyHeaders configured for every real host and proxy; the render smoke test sees server-rendered markup (not a client-only fallback, not a 400).', 'host validation since 19.2.21 / 20.3.17 / 21.1.5; 400 instead of CSR fallback from 22.0.0');
  if (eco.federation && (eco.federation.moduleFederation || eco.federation.nativeFederation || (eco.federation.configs || []).length)) add('federation-fleet', `Shared singletons (@angular/*, rxjs, zone.js, shared libraries) pinned to one exact version across host and every remote for v${to}; host validated with all remotes loaded together.`, 'singleton mismatch only shows at runtime');
  if ((profile?.workspace?.publishableLibs || []).length) add('library-peer-ranges', `Publishable libraries: peerDependencies on @angular/* widened or moved to include ^${to}.0.0, library version bumped per your release policy, no public API change without approval.`, 'Halodoc: stale peer range slipped through');
  if (to === 22) add('v22-defaults', 'v22 default changes reviewed: OnPush by default (change-detection-eager migration keeps Eager), strictTemplates default (strict-templates-default migration), incremental hydration default, HttpClient fetch backend (http-xhr-backend migration). Each kept or adopted on purpose and logged.', 'behavior-changing defaults');
  for (const c of hop.curated?.manual || []) items.push({ key: `curated:${c.key}`, source: 'curated', phase: c.phase || 'during', text: c.text, why: c.why || '' });
  return items;
}

/** Builds the full checklist for a hop. Existing statuses (from a previous run) are preserved. */
export function buildChecklist(hop, profile, guide, previous = null) {
  const opts = projectOptions(profile);
  const byKey = Object.fromEntries((previous?.items || []).map((i) => [i.key, i]));
  const progress = (key, naReason = null) => {
    const p = byKey[key];
    return p ? { status: p.status, reason: p.reason, note: p.note, updatedAt: p.updatedAt } : { status: naReason ? 'na' : 'open', reason: naReason };
  };
  const stepIndex = {};
  for (const s of guide.steps) {
    const key = guide.steps.filter((x) => x.id === s.id).length > 1 ? `${s.id}@${s.possibleIn}` : s.id;
    stepIndex[key] = s;
  }
  const items = [];
  for (const phase of ['before', 'during', 'after']) {
    for (const id of hop.generated.updateGuide[phase]) {
      const s = stepIndex[id];
      if (!s) continue;
      const cond = conditionResult(s, opts);
      const key = `guide:${id}`;
      items.push({
        key, source: 'update-guide', phase, level: s.level, text: s.action.replace(/\s*\n\s*/g, ' ').trim(),
        ...progress(key, cond && `auto: ${cond}`),
      });
    }
  }
  for (const [pkg, list] of Object.entries(hop.generated.automaticMigrations)) {
    for (const m of list) {
      const key = `migration:${pkg.split(' ')[0]}:${m.name}`;
      const relevant = pkg.startsWith('@angular/material') ? opts.material : pkg.startsWith('@ngrx') ? !!(profile?.ecosystem?.ngrx || []).length : true;
      items.push({
        key, source: 'migration', phase: 'during',
        text: `${m.optional ? 'Optional migration — decide and log: ' : 'Confirm the automatic migration ran and review its diff: '}${pkg.split(' ')[0]} \`${m.name}\` — ${m.description}`,
        ...progress(key, relevant ? null : 'auto: package not used'),
      });
    }
  }
  for (const it of projectItems(hop, profile)) items.push({ ...it, ...progress(it.key) });
  return { hop: `v${hop.from}-to-v${hop.to}`, from: hop.from, to: hop.to, options: opts, items };
}

export function summarize(cl) {
  const s = { total: cl.items.length, done: 0, na: 0, open: 0 };
  for (const i of cl.items) s[i.status === 'done' ? 'done' : i.status === 'na' ? 'na' : 'open']++;
  s.coverage = s.total ? Math.round(((s.done + s.na) / s.total) * 1000) / 10 : 100;
  return s;
}

export function nodeAdvice(range) {
  return { range, ok: satisfies(process.versions.node, range) };
}
