/**
 * The shader registry (docs/SHADER_REGISTRY.md): every kind defined with `defineKind('name', ...)` and every function
 * that builds a material (`new ...Material(` outside a defineKind) must have its row in the registry, and every row
 * must still be found in the code. So a new shader cannot slip in without someone first reading the list of the ones
 * there are (Arnd, 2026-11-30: check the registry, adapt or parametrize before building a new shader).
 *
 * Node built-ins only. `check` returns a list of problems (empty: green).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, codeOnly, listFiles } from './guards.mjs';

export const REGISTRY = 'docs/SHADER_REGISTRY.md';

/** The shaders the code builds: kind names, and `name()` for a function that builds a material outside a kind. */
export function shadersIn(root, files) {
  const found = [];
  for (const file of files) {
    const src = fs.readFileSync(path.join(root, file), 'utf8'), code = codeOnly(src);
    for (const m of src.matchAll(/\bdefineKind\(\s*'([^']+)'/g)) found.push({ name: m[1], file });
    // A material made outside a kind: the function (or const) it is made in.
    const lines = code.split('\n');
    let owner = null;
    for (const [i, line] of lines.entries()) {
      const head = /^(?:export\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=)/.exec(line);
      if (head) owner = { name: head[1] ?? head[2], kind: /defineKind\(/.test(line) };
      // (A plain WebGL program counts too: the loading tunnel's, built before three.js is loaded.)
      if ((/\bnew\s+\w*Material\s*\(/.test(line) || /\.createProgram\s*\(/.test(line)) && !(owner?.kind)) {
        if (/^\s*export const defineKind\b/.test(line)) continue;
        found.push({ name: owner ? `${owner.name}()` : `${file}:${i + 1}`, file });
      }
    }
  }
  const seen = new Set();
  return found.filter((s) => (seen.has(s.name) ? false : seen.add(s.name)));
}

/** The registry's rows: the backticked first column of each table row. */
export function rowsOf(text) {
  return [...text.matchAll(/^\|\s*`([^`]+)`\s*\|/gm)].map((m) => m[1]);
}

export function check(root = REPO, files = listFiles(root, 'src'), registry = fs.readFileSync(path.join(root, REGISTRY), 'utf8')) {
  const rows = new Set(rowsOf(registry)), built = shadersIn(root, files);
  const names = new Set(built.map((s) => s.name));
  const problems = [];
  for (const s of built) if (!rows.has(s.name)) problems.push(`${s.file}  builds shader "${s.name}", which ${REGISTRY} does not list: first check the registry for one to adapt or parametrize; if none fits, add its row and say why`);
  for (const r of rows) if (!names.has(r)) problems.push(`${REGISTRY}  lists "${r}", which the code no longer builds: take its row out`);
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const p = check();
  console.log(p.length ? p.join('\n') : 'shader registry: green');
  process.exitCode = p.length ? 1 : 0;
}
