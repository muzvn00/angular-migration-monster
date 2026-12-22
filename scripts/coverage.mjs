#!/usr/bin/env node
// Coverage gate: every checklist item of a hop must be done, or n/a with a reason.
// The checklist comes from the official update guide data, the automatic migrations of the hop
// and project-specific items (scripts/lib/checklist.mjs). Exit 0 only at 100%.

import path from 'node:path';
import {
  parseArgs, printHelpAndExit, fail, readJson, writeJson, findProjectRoot, loadData, saveState, appendLog, loadState, nowIso, git, gitStatus,
} from './lib/common.mjs';
import { buildChecklist, summarize } from './lib/checklist.mjs';

const HELP = `
Usage:
  node <skill>/scripts/coverage.mjs --hop <targetMajor>                 show status, exit 1 if items are open
  node <skill>/scripts/coverage.mjs --hop <N> --list [open|na|done|all]  list items with keys
  node <skill>/scripts/coverage.mjs --hop <N> --set <key> --status done --note "what was done"
  node <skill>/scripts/coverage.mjs --hop <N> --set <key> --status na --reason "why it does not apply"
  node <skill>/scripts/coverage.mjs --hop <N> --set-all-source migration --status done --note "reviewed diff of each migration commit"

Keys look like guide:<id>, migration:<package>:<name>, skill:<name>.
n/a always needs a concrete reason ("feature not used: no HttpClientModule imports found").
`;

const args = parseArgs(process.argv.slice(2), ['help']);
if (args.help || !args.hop) printHelpAndExit(HELP, args.help ? 0 : 1);
const root = args.root ? path.resolve(String(args.root)) : findProjectRoot();
const to = Number(String(args.hop).replace(/^v/, ''));
const state = loadState(root) || {};
const hopMeta = (state.hops || []).find((h) => h.to === to);
const from = hopMeta?.from ?? (to === 4 ? 2 : to - 1);
const id = `v${from}-to-v${to}`;
const hop = loadData('hops.json').hops[id];
if (!hop) fail(`Unknown hop ${id}.`);
const profile = readJson(path.join(root, '.migration', 'profile.json'), null);
if (!profile) fail('Run detect.mjs first.');
const file = path.join(root, '.migration', 'checklists', `hop-${to}.json`);
const cl = buildChecklist(hop, profile, loadData('update-guide.json'), readJson(file, null));

const setStatus = (item, status) => {
  if (!['done', 'na', 'open'].includes(status)) fail('--status must be done, na or open');
  if (status === 'na' && !args.reason) fail('n/a needs --reason');
  if (status === 'done' && !args.note) fail('done needs --note (what was done or how it was confirmed)');
  item.status = status;
  item.reason = status === 'na' ? String(args.reason) : null;
  item.note = status === 'done' ? String(args.note) : item.note;
  item.updatedAt = nowIso();
};

if (args.set) {
  const item = cl.items.find((i) => i.key === args.set);
  if (!item) fail(`No item ${args.set}. Use --list all to see keys.`);
  setStatus(item, String(args.status));
  appendLog(root, `coverage hop-${to}: ${item.key} → ${item.status}${item.reason ? ` (${item.reason})` : ''}${item.note ? ` (${item.note})` : ''}`);
}
if (args['set-all-source']) {
  const items = cl.items.filter((i) => i.source === args['set-all-source'] && i.status === 'open');
  for (const i of items) setStatus(i, String(args.status));
  appendLog(root, `coverage hop-${to}: ${items.length} open ${args['set-all-source']} items → ${args.status}`);
}

writeJson(file, cl);
const sum = summarize(cl);
saveState(root, { coverage: { ...(state.coverage || {}), [to]: sum } });

if (args.list) {
  const which = args.list === true ? 'open' : String(args.list);
  for (const i of cl.items.filter((x) => which === 'all' || x.status === which)) {
    console.log(`[${i.status}] ${i.key} (${i.source}${i.phase ? `, ${i.phase}` : ''})\n    ${i.text.slice(0, 400)}${i.reason ? `\n    reason: ${i.reason}` : ''}${i.note ? `\n    note: ${i.note}` : ''}`);
  }
}
console.log(`Coverage ${id}: ${sum.done} done, ${sum.na} n/a, ${sum.open} open of ${sum.total} (${sum.coverage}%)`);
if (!sum.open) {
  const gate = readJson(path.join(root, '.migration', 'gates', `hop-${to}.json`), null);
  // Tracked files must still be what the gate tested.
  const stale = gate && gitStatus(root).isRepo && (!gate.commit || git(root, ['diff', '--quiet', gate.commit, '--', '.', ':(exclude).migration']).code !== 0);
  if (hopMeta?.status === 'green') console.log(`Hop ${id} is already green.`);
  else if (gate?.passed && !gate.partial && !stale) {
    const hops = (loadState(root)?.hops || []).map((h) => (h.to === to ? { ...h, status: 'green', greenAt: nowIso() } : h));
    const next = hops.find((h) => h.status !== 'green');
    saveState(root, { hops, currentHop: next?.id || null, phase: next ? 'executing' : 'target-reached' });
    appendLog(root, `hop ${id} green (gate passed, checklist complete)`);
    console.log(`Hop ${id} is green. Commit .migration/, then: git tag migration/v${to}-green`);
  } else {
    const why = !gate ? 'was not run' : !gate.passed ? 'did not pass' : gate.partial ? 'was a partial run (--only)' : 'is out of date: files changed after it ran';
    console.log(`Checklist complete, but the gate for hop ${to} ${why}. Run verify.mjs --hop ${to}.`);
  }
}
if (sum.open) console.log(`Not complete. List open items: node <skill>/scripts/coverage.mjs --hop ${to} --list open`);
process.exit(sum.open ? 1 : 0);
