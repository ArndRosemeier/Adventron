/**
 * The clean cut (rules.json "cleanCut"): Adventron carries no NPC code from MasterWorld. Three tripwires:
 *
 *  - paths:  none of MasterWorld's people, town life, routines, talk, persona, rumour, VGM or folk files exists here,
 *            and nothing imports one.
 *  - names:  none of their tell-tale names (TownLife, routines, Director, VGM, ...) appears in the source, comments
 *            included: a copied doc comment is a copied idea.
 *  - copied: no file holds `copied` or more lines that, in MasterWorld, appear only in those files (the line
 *            fingerprints in clean-cut-fingerprints.json; `node tools/guards/cleanCut.mjs --fingerprint <MasterWorld>`
 *            makes them again from a MasterWorld checkout).
 *
 * Node built-ins only. Each check returns a list of problems (empty: green).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, RULES, importsOf, listFiles } from './guards.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FINGERPRINTS = path.join(HERE, 'clean-cut-fingerprints.json');
const CUT = RULES.cleanCut;

const under = (file, p) => (p.endsWith('/') ? file.startsWith(p) : file === p || file === p.replace(/\.ts$/, ''));

/** A line's fingerprint: trimmed, inner whitespace folded, hashed. Short lines say too little to count. */
export function fingerprint(line) {
  const t = line.trim().replace(/\s+/g, ' ');
  return t.length < 30 ? null : crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);
}

/** Banned files present, and imports of them. */
export function checkPaths(root, files, paths = CUT.paths) {
  const problems = [];
  for (const f of files) if (paths.some((p) => under(f, p))) problems.push(`${f}  is one of MasterWorld's NPC files (${CUT.why})`);
  for (const f of files) {
    for (const imp of importsOf(root, f)) {
      if (paths.some((p) => under(imp, p))) problems.push(`${f}  imports ${imp}: MasterWorld NPC code (${CUT.why})`);
      if (/masterworld/i.test(imp)) problems.push(`${f}  imports ${imp}: nothing is imported from MasterWorld`);
    }
  }
  return problems;
}

/** Tell-tale names anywhere in a file, comments included. */
export function checkNames(root, files, pattern = CUT.names) {
  const problems = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const re = new RegExp(pattern, 'g');
    let m;
    while ((m = re.exec(text))) problems.push(`${f}:${text.slice(0, m.index).split('\n').length}  "${m[0]}" is a MasterWorld NPC name (${CUT.why})`);
  }
  return problems;
}

/** Files that hold `most` or more lines found only in MasterWorld's NPC files. */
export function checkCopied(root, files, prints = readFingerprints(), most = CUT.copied) {
  const problems = [];
  for (const f of files) {
    const hits = new Map();
    for (const line of fs.readFileSync(path.join(root, f), 'utf8').split('\n')) {
      const h = fingerprint(line);
      const from = h && prints[h];
      if (from) hits.set(from, (hits.get(from) ?? 0) + 1);
    }
    for (const [from, n] of hits) if (n >= most) problems.push(`${f}  holds ${n} lines of MasterWorld's ${from} (${CUT.why})`);
  }
  return problems;
}

export function readFingerprints() {
  const { files, lines } = JSON.parse(fs.readFileSync(FINGERPRINTS, 'utf8'));
  const out = {};
  for (const [h, i] of Object.entries(lines)) out[h] = files[i];
  return out;
}

/** The fingerprints of the lines only MasterWorld's NPC files hold (not any other file of its src). */
export function makeFingerprints(mw, paths = CUT.paths) {
  const all = listFiles(mw, 'src').filter((f) => f.endsWith('.ts'));
  const banned = all.filter((f) => paths.some((p) => under(f, p)));
  const elsewhere = new Set();
  for (const f of all) if (!banned.includes(f)) for (const l of fs.readFileSync(path.join(mw, f), 'utf8').split('\n')) { const h = fingerprint(l); if (h) elsewhere.add(h); }
  const lines = {};
  banned.forEach((f, i) => {
    for (const l of fs.readFileSync(path.join(mw, f), 'utf8').split('\n')) { const h = fingerprint(l); if (h && !elsewhere.has(h) && !(h in lines)) lines[h] = i; }
  });
  const sorted = Object.fromEntries(Object.entries(lines).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { files: banned, lines: sorted };
}

/** Everything the clean cut scans: src and test (tools and docs may name what they keep out). */
export const scanned = (root = REPO) => CUT.scan.flatMap((d) => listFiles(root, d));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--fingerprint');
  if (at > 0) {
    const fp = makeFingerprints(path.resolve(process.argv[at + 1]));
    fs.writeFileSync(FINGERPRINTS, JSON.stringify(fp) + '\n');
    console.log(`clean cut: ${Object.keys(fp.lines).length} lines of ${fp.files.length} MasterWorld files`);
  } else {
    const files = scanned();
    const all = [...checkPaths(REPO, files), ...checkNames(REPO, files), ...checkCopied(REPO, files)];
    console.log(all.length ? all.join('\n') : 'clean cut: green');
    process.exitCode = all.length ? 1 : 0;
  }
}
