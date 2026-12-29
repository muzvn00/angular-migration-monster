// Matches command output and project files against data/known-issues.json.
// Used by diagnose.mjs and verify.mjs. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { loadData, readJson, walk, rel, minVersionOf, majorOf, declaredDeps } from './common.mjs';

const MAX_FILE_BYTES = 2_000_000;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

export const loadIssues = () => loadData('known-issues.json').issues;

/** True when the issue is seen on the hop to `major`. No major means every hop. */
export function inRange(entry, major) {
  if (!major) return true;
  return major >= entry.from && (entry.to == null || major <= entry.to);
}

/** Issues whose patterns match the text. Those for the current hop come first. */
export function matchText(text, { hop = null, issues = loadIssues() } = {}) {
  const clean = String(text).replace(ANSI, '').replace(/\r\n/g, '\n');
  const hits = [];
  for (const issue of issues) {
    for (const source of issue.match) {
      const m = new RegExp(source, 'im').exec(clean);
      if (!m) continue;
      const lineStart = clean.lastIndexOf('\n', m.index) + 1;
      const lineEnd = clean.indexOf('\n', m.index);
      hits.push({ issue, line: clean.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim().slice(0, 240), thisHop: inRange(issue, hop) });
      break;
    }
  }
  return hits.sort((a, b) => Number(b.thisHop) - Number(a.thisHop));
}

/** BOM or bytes that are not UTF-8. */
export function encodingProblem(buffer) {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return 'UTF-8 BOM';
  if ((buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[0] === 0xfe && buffer[1] === 0xff)) return 'UTF-16';
  return Buffer.compare(Buffer.from(buffer.toString('utf8'), 'utf8'), buffer) === 0 ? null : 'not UTF-8';
}

/**
 * Issues the project is likely to meet, with the files that show it. `hops` lists target majors (empty
 * means any); each result says on which of them it applies. The project is read once.
 */
export function scanProject(root, { hops = [], stage = null, issues = loadIssues() } = {}) {
  const deps = declaredDeps(root);
  const active = [];
  for (const issue of issues) {
    // Modernization schematics are not part of a hop.
    if ((issue.stage === 'modernize') !== (stage === 'modernize')) continue;
    for (const s of issue.scan) {
      const at = hops.filter((h) => inRange(issue, h) && (!s.hops || (h >= s.hops[0] && h <= s.hops[1])));
      if (hops.length && !at.length) continue;
      if (s.dep && !(s.dep in deps)) continue;
      if (s.dep && s.below && !(majorOf(minVersionOf(deps[s.dep])) < s.below)) continue;
      active.push({ issue, hops: at, dep: s.dep, file: s.file && new RegExp(s.file), content: s.content && new RegExp(s.content, 'm'), encoding: !!s.encoding });
    }
  }
  const found = new Map();
  const add = ({ issue, hops: at }, where) => {
    const f = found.get(issue.id) || { issue, hops: [], files: [], count: 0 };
    f.hops = [...new Set([...f.hops, ...at])].sort((a, b) => a - b);
    f.count++;
    if (f.files.length < 5) f.files.push(where);
    found.set(issue.id, f);
  };
  for (const a of active) if (!a.file) add(a, `package.json: ${a.dep}`);
  const byFile = active.filter((a) => a.file);
  if (byFile.length) {
    for (const file of walk(root, null)) {
      const name = rel(root, file);
      const checks = byFile.filter((a) => a.file.test(name));
      if (!checks.length) continue;
      const needsText = checks.some((a) => a.content || a.encoding);
      let buffer = null;
      try { if (needsText && fs.statSync(file).size <= MAX_FILE_BYTES) buffer = fs.readFileSync(file); } catch { continue; }
      const text = buffer && buffer.toString('utf8');
      const seen = new Set();
      for (const a of checks) {
        if (seen.has(a.issue.id)) continue;
        let where = null;
        if (a.encoding) { const p = buffer && encodingProblem(buffer); if (p) where = `${name} (${p})`; }
        else if (!a.content) where = name;
        else { const m = text == null ? null : a.content.exec(text); if (m) where = `${name}:${text.slice(0, m.index).split('\n').length}`; }
        if (where) { seen.add(a.issue.id); add(a, where); }
      }
    }
  }
  return [...found.values()];
}

export function describe(issue, { indent = '  ' } = {}) {
  const range = issue.to == null ? `v${issue.from}+` : issue.from === issue.to ? `v${issue.from}` : `v${issue.from} to v${issue.to}`;
  const lines = [`[${issue.id}] ${issue.title} (${range})`, `${indent}cause: ${issue.cause}`, `${indent}fix: ${issue.fix}`];
  if (issue.fixedIn) lines.push(`${indent}fixed in: ${issue.fixedIn}`);
  if (issue.ask) lines.push(`${indent}ask the user before applying this fix`);
  if (issue.evidence === 'reported') lines.push(`${indent}reported by users only: confirm the cause before acting`);
  lines.push(`${indent}source: ${issue.source.join(' ')}`);
  return lines.join('\n');
}
