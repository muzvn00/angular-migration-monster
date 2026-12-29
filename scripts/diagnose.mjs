#!/usr/bin/env node
// Looks up known Angular upgrade failures: in command output after a failure, or in the project
// before a hop. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, printHelpAndExit, fail, readJson, readText, exists, findProjectRoot, loadState, rel } from './lib/common.mjs';
import { loadIssues, matchText, scanProject, describe, inRange } from './lib/known-issues.mjs';

const HELP = `
Usage: node <skill>/scripts/diagnose.mjs                      # failed checks of the last gate
       node <skill>/scripts/diagnose.mjs --log <file>[,<file>] # saved command output ("-" reads stdin)
       node <skill>/scripts/diagnose.mjs --scan [--hop <major>] # before a hop: what this project is likely to hit
       node <skill>/scripts/diagnose.mjs --scan --modernize     # before the Phase 4 schematics
       node <skill>/scripts/diagnose.mjs --search <text>        # look in the list of known failures

Options: --hop <major> (default: current hop in state.json), --root <dir>, --json
A match is a lead, not proof: check the cause against the project before changing anything.
Exit code 0, also when nothing matches; 1 on wrong usage.
`;

const args = parseArgs(process.argv.slice(2), ['help', 'scan', 'modernize', 'json']);
if (args.help) printHelpAndExit(HELP);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const state = loadState(root) || {};
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
const major = (v) => { const n = Number(String(v).replace(/^v/, '')); return Number.isInteger(n) && n > 0 ? n : null; };
const current = (state.hops || []).find((h) => h.id === state.currentHop);
const hop = args.hop ? major(args.hop) : current?.to || null;
if (args.hop && !hop) fail('--hop needs a major version, for example --hop 18.');
const issues = loadIssues();
const print = (value, text) => console.log(args.json ? JSON.stringify(value, null, 2) : text);

if (args.search) {
  if (args.search === true) fail('--search needs a text.');
  const words = String(args.search).toLowerCase().split(/\s+/);
  const hits = issues.filter((i) => { const t = JSON.stringify(i).toLowerCase(); return words.every((w) => t.includes(w)) && inRange(i, args.hop ? hop : null); });
  print(hits, hits.length ? hits.map((i) => describe(i)).join('\n\n') : `Nothing about "${args.search}".`);
  process.exit(0);
}

if (args.scan) {
  const at = hop || (args.modernize ? profile?.start?.angularMajor : null);
  if (!at && !args.modernize) fail('No current hop in .migration/state.json. Pass --hop <major>.');
  const hits = scanProject(root, { hops: at ? [at] : [], stage: args.modernize ? 'modernize' : null, issues });
  const what = args.modernize ? 'the modernization schematics' : `the hop to v${at}`;
  print(hits, hits.length
    ? `${hits.length} known problem(s) this project may meet on ${what}:\n\n${hits.map((h) => `${describe(h.issue)}\n  found in: ${h.files.join(', ')}${h.count > h.files.length ? ` and ${h.count - h.files.length} more` : ''}`).join('\n\n')}`
    : `No known problem found for ${what}. ${args.modernize ? 'Still commit and gate after each one.' : 'Still read the hop file.'}`);
  process.exit(0);
}

let sources;
if (args.log) {
  if (args.log === true) fail('--log needs a file, or - for stdin.');
  sources = String(args.log).split(',').map((f) => {
    if (f === '-') return { name: 'stdin', text: fs.readFileSync(0, 'utf8') };
    const file = path.resolve(f);
    if (!exists(file)) fail(`No file ${f}`);
    return { name: rel(root, file), text: readText(file) };
  });
} else {
  const label = state.lastGate?.hop;
  const gate = label && readJson(path.join(root, '.migration', 'gates', `hop-${label}.json`), null);
  if (!gate) fail('No gate result yet. Pass --log <file>, or --scan for a check before the hop.');
  sources = gate.results.filter((r) => r.status !== 'pass' && r.log).map((r) => ({ name: r.log, text: readText(path.join(root, r.log)) || r.logTail || '' }));
  if (!sources.length) { print([], `The last gate (hop ${label}) has no failed check with a log.`); process.exit(0); }
}

const results = sources.map((s) => ({ source: s.name, matches: matchText(s.text, { hop, issues }) }));
print(results, results.map((r) => {
  if (!r.matches.length) return `${r.source}: no known failure matches. Follow the fix loop in references/troubleshooting.md with the first error of the log.`;
  return `${r.source}:\n\n${r.matches.map((m) => `${describe(m.issue)}\n  matched: ${m.line}${m.thisHop ? '' : `\n  usually seen on another hop, so less likely here`}`).join('\n\n')}`;
}).join('\n\n'));
