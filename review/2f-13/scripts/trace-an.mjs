// Streams a big Chrome trace; finds long tasks (>= LONG ms) on the renderer and GPU main threads and lists what
// is inside them: GC, JS functions (from FunctionCall data and CPU profile samples), shader compiles, texture uploads.
// node trace-an.mjs trace.json [LONG=40]
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const file = process.argv[2], LONG = Number(process.argv[3] ?? 40) * 1000;
const threads = new Map(); // `${pid}:${tid}` -> name
const procs = new Map();
const xs = []; // complete events of interest (all X with dur>=1ms, plus all GC / compile / upload events)
const samples = []; // {pid,tid,ts,nodeId}
const nodes = new Map(); // `${pid}:${id}` -> {name,url,line,parent}
const profThread = new Map(); // profile id -> `${pid}:${tid}`
const profTs = new Map();
const KEEP = /GC|Scavenge|MarkCompact|Compile|Shader|Program|TexImage|TexSubImage|Upload|FunctionCall|v8\.callFunction|RunMicrotasks|FireAnimationFrame|EvaluateScript|v8\.compile|Decode|Paint|Commit|RunTask|ThreadControllerImpl|GpuChannel|DoCompile|Link|SwapBuffers|Present|Frame|Draw|WebGL|ANGLE|Flush|Finish/i;
let lines = 0;
const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
for await (let line of rl) {
  lines++;
  line = line.trim();
  if (!line.startsWith('{')) { const i = line.indexOf('{"'); if (i < 0) continue; line = line.slice(i); }
  if (line.endsWith(',')) line = line.slice(0, -1);
  if (line.endsWith(']}') ) line = line.slice(0, -2);
  let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.ph === 'M') {
    if (e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name);
    if (e.name === 'process_name') procs.set(e.pid, e.args.name);
    continue;
  }
  if (e.name === 'Profile') { profTs.set(`${e.pid}:${e.id}`, e.args?.data?.startTime ?? e.ts); profThread.set(`${e.pid}:${e.id}`, `${e.pid}:${e.tid}`); continue; }
  if (e.name === 'ProfileChunk') {
    const d = e.args?.data; if (!d) continue;
    const key = profThread.get(`${e.pid}:${e.id}`) ?? `${e.pid}:${e.tid}`;
    for (const n of d.cpuProfile?.nodes ?? []) nodes.set(`${e.pid}:${e.id}:${n.id}`, { name: n.callFrame.functionName || '(anon)', url: n.callFrame.url, line: n.callFrame.lineNumber, parent: n.parent });
    const s = d.cpuProfile?.samples ?? [], dt = d.timeDeltas ?? [];
    const pk = `${e.pid}:${e.id}`; let ts = profTs.get(pk) ?? e.ts;
    // timeDeltas accumulate from the profile's start; ProfileChunk chunks continue the running time
    for (let i = 0; i < s.length; i++) { ts += dt[i] ?? 0; samples.push({ pid: e.pid, pid2: e.id, key, ts, node: s[i] }); }
    profTs.set(pk, ts);
    continue;
  }
  if (e.ph === 'X' && (e.dur >= 1000 || KEEP.test(e.name))) xs.push({ pid: e.pid, tid: e.tid, name: e.name, ts: e.ts, dur: e.dur ?? 0, args: e.args });
}
console.log(`lines ${lines}, events kept ${xs.length}, samples ${samples.length}`);
// fix sample timestamps: Profile events carry startTime; re-base using the Profile start where known
const nameOf = (pid, tid) => `${procs.get(pid) ?? pid}/${threads.get(`${pid}:${tid}`) ?? tid}`;
const mains = new Set([...threads].filter(([, n]) => /CrRendererMain|CrGpuMain|VizCompositorThread|Compositor/.test(n)).map(([k]) => k));
const long = xs.filter((e) => e.dur >= LONG && mains.has(`${e.pid}:${e.tid}`) && /RunTask|ThreadControllerImpl::RunTask|TaskQueueManager|PostTask|Task$/i.test(e.name));
long.sort((a, b) => b.dur - a.dur);
console.log(`long tasks (>= ${LONG / 1000} ms) on main threads: ${long.length}`);
const seen = [];
for (const L of long.slice(0, 12)) {
  if (seen.some((s) => Math.abs(s - L.ts) < 1000)) continue; seen.push(L.ts);
  const key = `${L.pid}:${L.tid}`;
  const inside = xs.filter((e) => `${e.pid}:${e.tid}` === key && e !== L && e.ts >= L.ts && e.ts + e.dur <= L.ts + L.dur + 1);
  const byName = new Map();
  for (const e of inside) { const k = e.name + (e.args?.data?.functionName ? ` ${e.args.data.functionName} ${e.args.data.url ?? ''}:${e.args.data.lineNumber ?? ''}` : ''); byName.set(k, (byName.get(k) ?? 0) + e.dur); }
  const tops = [...byName].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${(v / 1000).toFixed(1)}ms ${k}`);
  // JS: samples in the window on that thread, by self function
  const ss = samples.filter((s) => s.key === key && s.ts >= L.ts && s.ts <= L.ts + L.dur);
  const fn = new Map();
  for (const s of ss) { const n = nodes.get(`${s.pid}:${s.pid2}:${s.node}`); const k = n ? `${n.name} ${(n.url ?? '').split('/').pop()}:${n.line}` : '?'; fn.set(k, (fn.get(k) ?? 0) + 1); }
  const jsTop = [...fn].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${v}x ${k}`);
  // inclusive: every function on the stack (once per sample)
  const inc = new Map();
  for (const s of ss) { const seenF = new Set(); let id = s.node, guard = 0; while (id != null && guard++ < 200) { const n = nodes.get(`${s.pid}:${s.pid2}:${id}`); if (!n) break; const k = `${n.name} ${(n.url ?? '').split('/').pop()}:${n.line}`; if (!seenF.has(k) && n.url) { seenF.add(k); inc.set(k, (inc.get(k) ?? 0) + 1); } id = n.parent; } }
  const incTop = [...inc].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${v}x ${k}`);
  console.log('  JS inclusive: ' + incTop.join(' | '));
  // other threads at the same time: GPU main
  const gpu = xs.filter((e) => /CrGpuMain/.test(threads.get(`${e.pid}:${e.tid}`) ?? '') && e.ts < L.ts + L.dur && e.ts + e.dur > L.ts && e.dur > 3000);
  const gpuTop = new Map(); for (const e of gpu) gpuTop.set(e.name, (gpuTop.get(e.name) ?? 0) + e.dur);
  console.log(`\n== ${(L.dur / 1000).toFixed(1)} ms ${L.name} on ${nameOf(L.pid, L.tid)} at ts ${(L.ts / 1e6).toFixed(3)} s`);
  console.log('  inside: ' + tops.join(' | '));
  console.log('  JS samples (' + ss.length + '): ' + jsTop.join(' | '));
  console.log('  GPU main meanwhile (>3 ms): ' + [...gpuTop].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${(v / 1000).toFixed(1)}ms ${k}`).join(' | '));
}
// GC overall
const gcs = xs.filter((e) => /GC|Scavenge|MarkCompact/.test(e.name) && e.dur > 5000).sort((a, b) => b.dur - a.dur).slice(0, 8);
console.log('\nlongest GC events: ' + gcs.map((e) => `${(e.dur / 1000).toFixed(1)}ms ${e.name} on ${nameOf(e.pid, e.tid)}`).join(' | '));
const comp = xs.filter((e) => /Compile|Shader|Program|Link/.test(e.name) && e.dur > 3000).sort((a, b) => b.dur - a.dur).slice(0, 8);
console.log('longest compile/link events: ' + comp.map((e) => `${(e.dur / 1000).toFixed(1)}ms ${e.name} on ${nameOf(e.pid, e.tid)}`).join(' | '));
const up = xs.filter((e) => /TexImage|TexSubImage|Upload/.test(e.name) && e.dur > 2000).sort((a, b) => b.dur - a.dur).slice(0, 6);
console.log('longest texture uploads: ' + up.map((e) => `${(e.dur / 1000).toFixed(1)}ms ${e.name} on ${nameOf(e.pid, e.tid)}`).join(' | '));


