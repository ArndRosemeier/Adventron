/// <reference lib="webworker" />
/**
 * The loading tunnel's worker: draws the way into the canvas the page handed over (tunnelLoop.ts), at the display's
 * beat, whatever the page's own thread is busy with.
 */
import { TunnelLoop, type TunnelNews, type TunnelOrder } from './tunnelLoop';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let loop: TunnelLoop | null = null;
scope.onmessage = (e: MessageEvent<TunnelOrder>) => {
  const o = e.data;
  if (o.kind === 'start') loop = new TunnelLoop(o.canvas, o.urls, o.calm, o.w, o.h, (n: TunnelNews) => scope.postMessage(n));
  else loop?.order(o);
};
