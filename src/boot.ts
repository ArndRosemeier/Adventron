/**
 * The page's first script, kept small: it shows the title (or the loading screen) at once, then fetches
 * the game's code (three.js and the rest, a few megabytes) and starts it (plan D46: the title covers the
 * whole start, from the first second). Nothing here may import three.js or the game.
 */
import { LoadingScreen } from './app/loading';
import { params } from './app/params';
import { SettingsStore } from './app/settings';
import { Sound } from './app/sound';
import { Title } from './app/title/title';
import type { Menu } from './app/menu';
import { installPackFetch } from './workers/packFetch';
import { PENDING_LOAD, loadLocal } from './persist/local';

// The people's and animals' packs: the start's files come as one bundle and stay in the browser's cache; the rest
// come one by one, queued and retried (a static host answers a burst with 503s). See workers/packStore.ts.
const packs = installPackFetch(globalThis, import.meta.env.BASE_URL, { tidy: true });

const settings = new SettingsStore();
const sound = new Sound();
settings.watch((s) => sound.mix(s));
const menus: { menu: Menu | null } = { menu: null };
const calm = settings.current.calm || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Continue (or Load) restarted the page: the title opens as it was left, not with its opening again.
const resuming = typeof loadLocal(PENDING_LOAD) === 'string';
const title = params.title ? new Title(Title.drawToday(), sound, { openSettings: () => menus.menu?.showDialog('settings'), whatsNew: () => menus.menu?.showDialog('news'), toggleSound: () => settings.set({ muted: !settings.current.muted }) }, calm, resuming) : null;
const loading = title?.screen ?? new LoadingScreen();
loading.set('Fetching the world');
// The start's people and animals download beside the game's code (the title already shows).
void packs.warm();
// One frame for the title to be painted before the game's code arrives and its start keeps the page busy.
await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
// The game's code; if it cannot be fetched, the screen says so (start reports its own failures).
const game = await import('./main').catch((err: unknown) => {
  // (A page kept from before the last release: index.html fetches it again, once.)
  if (/dynamically imported module|Importing a module script failed/i.test(err instanceof Error ? err.message : '')) (globalThis as { __reloadStale?: () => void }).__reloadStale?.();
  loading.fail('Could not load the game', err instanceof Error ? err.message : String(err));
  throw err;
});
await game.start({ settings, sound, title, loading, menus });
