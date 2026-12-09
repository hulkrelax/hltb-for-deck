import type { ServerAPI } from 'decky-frontend-lib';
import {
    getAutoFetch,
    getOverrides,
    getStats,
    librarySnapshotKey,
    getCache,
    updateCache,
} from '../hooks/Cache';
import {
    getLibraryApps,
    isLibrarySettled,
    LibraryApp,
    selectNewApps,
} from './library';
import { isStale, resolveStats, shouldRetry } from './statsResolver';

/**
 * Filling HLTB times for a whole library.
 *
 * HLTB has no bulk endpoint, so this is one search per game, paced by the queue
 * in hltbClient. A 500-game library therefore takes several minutes. That is
 * acceptable in the background; what is not acceptable is doing it without
 * being asked, so a full pass only ever runs from an explicit action.
 *
 * Newly added games are different: a handful of requests after installing
 * something is proportionate, and it is what keeps a sorted library from
 * quietly going out of date. The distinction is held by the stored snapshot --
 * see `syncNewGames`.
 */

export type BackfillProgress = {
    running: boolean;
    done: number;
    total: number;
    /** Title currently being looked up, for the progress line. */
    current: string;
    /** Games that ended with no usable time, for an honest summary. */
    missed: number;
    cancelled: boolean;
};

type Listener = (progress: BackfillProgress) => void;

const IDLE: BackfillProgress = {
    running: false,
    done: 0,
    total: 0,
    current: '',
    missed: 0,
    cancelled: false,
};

let progress: BackfillProgress = { ...IDLE };
let cancelRequested = false;
const listeners = new Set<Listener>();

function emit() {
    const snapshot = { ...progress };
    for (const listener of listeners) {
        try {
            listener(snapshot);
        } catch {
            // A broken subscriber must not stop the run.
        }
    }
}

export function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener({ ...progress });
    return () => {
        listeners.delete(listener);
    };
}

export function getProgress(): BackfillProgress {
    return { ...progress };
}

export function cancel() {
    if (progress.running) cancelRequested = true;
}

/** Games that need a lookup: uncached, stale, or a near-miss worth re-trying. */
async function selectPending(apps: LibraryApp[]): Promise<LibraryApp[]> {
    const pending: LibraryApp[] = [];
    for (const app of apps) {
        const cached = await getStats(`${app.appId}`);
        if (!cached) {
            pending.push(app);
            continue;
        }
        if (!shouldRetry(cached)) continue;
        if (cached.outcome === 'below-threshold' || isStale(cached)) {
            pending.push(app);
        }
    }
    return pending;
}

async function runQueue(
    serverApi: ServerAPI,
    apps: LibraryApp[]
): Promise<BackfillProgress> {
    progress = {
        running: true,
        done: 0,
        total: apps.length,
        current: '',
        missed: 0,
        cancelled: false,
    };
    cancelRequested = false;
    emit();

    const overrides = await getOverrides();

    for (const app of apps) {
        if (cancelRequested) {
            progress = { ...progress, cancelled: true };
            break;
        }
        progress = { ...progress, current: app.title };
        emit();

        try {
            const previous = await getStats(`${app.appId}`);
            const resolved = await resolveStats({
                serverApi,
                appId: app.appId,
                rawTitle: app.title,
                overrides,
                previous,
                fromBackfill: true,
            });
            await updateCache(`${app.appId}`, resolved);
            if (resolved.outcome !== 'matched') {
                progress = { ...progress, missed: progress.missed + 1 };
            }
        } catch {
            // One failed lookup is not a reason to abandon the rest; the row is
            // simply left uncached and picked up by the next pass.
            progress = { ...progress, missed: progress.missed + 1 };
        }

        progress = { ...progress, done: progress.done + 1 };
        emit();
    }

    progress = { ...progress, running: false, current: '' };
    emit();
    return { ...progress };
}

/** Fill in every game that needs it. Only ever called from an explicit action. */
export async function runFullBackfill(
    serverApi: ServerAPI
): Promise<BackfillProgress> {
    if (progress.running) return { ...progress };
    const apps = getLibraryApps();
    const pending = await selectPending(apps);
    // Record the library as seen even when nothing needs fetching, so the
    // watcher does not later treat the whole library as new.
    await saveSnapshot(apps);
    return runQueue(serverApi, pending);
}

/** Fill in one game now, e.g. straight after a manual correction. */
export async function refreshOne(
    serverApi: ServerAPI,
    app: LibraryApp
): Promise<void> {
    const overrides = await getOverrides();
    const previous = await getStats(`${app.appId}`);
    const resolved = await resolveStats({
        serverApi,
        appId: app.appId,
        rawTitle: app.title,
        overrides,
        previous,
    });
    await updateCache(`${app.appId}`, resolved);
}

async function saveSnapshot(apps: LibraryApp[]): Promise<void> {
    await updateCache(
        librarySnapshotKey,
        apps.map((app) => app.appId)
    );
}

async function loadSnapshot(): Promise<number[] | null> {
    const stored = await getCache<number[]>(librarySnapshotKey);
    return Array.isArray(stored) ? stored : null;
}

/**
 * Hard ceiling on an automatic fetch.
 *
 * Anything larger is not "some games were added", it is a bad snapshot or a
 * first-time library, and it gets left to the manual button. Without this cap a
 * single wrong snapshot turns into hundreds of requests at every startup, which
 * is enough sustained traffic through Decky's socket to make SteamUI stop
 * responding -- and because it repeats on each launch, Steam never recovers on
 * its own.
 */
export const AUTO_FETCH_MAX = 25;

/** Library size seen on the previous tick, to detect a still-filling store. */
let lastSeenCount: number | null = null;

/**
 * Fetch times for games that have appeared since the last check.
 *
 * Returns null when it does nothing. Deliberately conservative: it must never
 * be the reason a user's Steam is busy at startup.
 */
export async function syncNewGames(
    serverApi: ServerAPI
): Promise<BackfillProgress | null> {
    if (progress.running) return null;
    // Read every tick rather than captured at load, so turning the setting on
    // or off takes effect without restarting Steam.
    if (!(await getAutoFetch())) return null;

    const apps = getLibraryApps();
    const settled = isLibrarySettled(apps.length, lastSeenCount);
    lastSeenCount = apps.length;
    if (!settled) return null;

    const snapshot = await loadSnapshot();
    if (snapshot === null) {
        // First time: record what is already there and fetch nothing.
        await saveSnapshot(apps);
        return null;
    }

    const added = selectNewApps(apps, snapshot);
    await saveSnapshot(apps);
    if (!added.length) return null;

    if (added.length > AUTO_FETCH_MAX) {
        // Almost certainly a stale or partial snapshot rather than a real burst
        // of new games. Recording the library above means this self-corrects,
        // and the user can fill the gap deliberately.
        return null;
    }

    const pending = await selectPending(added);
    if (!pending.length) return null;
    return runQueue(serverApi, pending);
}

/**
 * Watch for library changes and fetch times for anything new.
 *
 * Polled rather than driven by Steam's app-overview events: those fire for
 * reasons unrelated to the library growing (playtime updates, install
 * progress), and a diff against the snapshot is both cheap and authoritative.
 *
 * Returns an unsubscribe for onDismount.
 */
export function startLibraryWatcher(
    serverApi: ServerAPI,
    intervalMs = 60_000
): () => void {
    let stopped = false;

    const tick = () => {
        if (stopped) return;
        try {
            // syncNewGames checks the opt-in itself and returns immediately
            // when it is off, so no work happens on a disabled tick.
            void syncNewGames(serverApi).catch(() => undefined);
        } catch {
            // A watcher must never be able to take the plugin down with it.
        }
    };

    // Deliberately late: at plugin load the collection store is usually still
    // filling, and the settled check above needs a prior reading anyway.
    const initial = setTimeout(tick, 30_000);
    const timer = setInterval(tick, intervalMs);

    return () => {
        stopped = true;
        clearTimeout(initial);
        clearInterval(timer);
    };
}

/** Test seam: forget all progress, subscribers and library readings. */
export function resetForTests() {
    progress = { ...IDLE };
    cancelRequested = false;
    listeners.clear();
    lastSeenCount = null;
}
