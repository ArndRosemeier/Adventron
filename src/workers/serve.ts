/// <reference lib="webworker" />
/**
 * The worker side of WorkerPool (pool.ts): answer each `{ id, job }` with `{ id, result }` (its buffers
 * transferred) or `{ id, error }`; a job may answer later (a promise).
 */
export function serve<Job, Result>(handle: (job: Job) => Answer<Result> | Promise<Answer<Result>>, stats?: () => Record<string, number>): void {
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  const fail = (id: number, err: unknown) => scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  scope.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
    const { id, job } = e.data;
    const t0 = performance.now();
    // How long the job took here, and what the worker counts (the load probe's job log, tools/shot/load.mjs).
    const answer = ({ result, transfer }: Answer<Result>) => scope.postMessage({ id, result, ms: performance.now() - t0, stats: stats?.() }, transfer);
    try {
      const got = handle(job);
      if (got instanceof Promise) got.then(answer, (err: unknown) => fail(id, err));
      else answer(got);
    } catch (err) {
      fail(id, err);
    }
  };
}

/** A job's result and the buffers to transfer with it. */
export interface Answer<Result> { result: Result; transfer: Transferable[] }
