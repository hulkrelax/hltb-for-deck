/**
 * Reading the Steam library.
 *
 * `collectionStore` is a SteamUI global that decky-frontend-lib does not type,
 * so it is declared here and every access is defensive. It is also not a
 * documented API: a Steam update can change the shape underneath us, and the
 * only acceptable failure is an empty library rather than a crash that takes
 * the plugin down with it.
 */

/** The fields this plugin needs from a Steam app overview. */
export type LibraryApp = {
    appId: number;
    title: string;
    /** Non-Steam shortcut. Their appids are generated and can change. */
    isShortcut: boolean;
    installed: boolean;
};

type UnknownOverview = {
    appid?: unknown;
    display_name?: unknown;
    installed?: unknown;
    BIsShortcut?: () => boolean;
    BIsModOrShortcut?: () => boolean;
};

declare global {
    // eslint-disable-next-line no-var
    var collectionStore:
        | {
              allAppsCollection?: {
                  allApps?: UnknownOverview[];
              };
          }
        | undefined;
}

function toLibraryApp(raw: UnknownOverview): LibraryApp | null {
    const appId = Number(raw?.appid);
    if (!Number.isFinite(appId) || appId <= 0) return null;
    const title = typeof raw.display_name === 'string' ? raw.display_name : '';
    if (!title.trim()) return null;

    let isShortcut = false;
    try {
        // Either predicate may be absent depending on the Steam build.
        isShortcut = Boolean(raw.BIsShortcut?.() ?? raw.BIsModOrShortcut?.());
    } catch {
        isShortcut = false;
    }

    return {
        appId,
        title,
        isShortcut,
        installed: raw.installed === true,
    };
}

/**
 * Every app in the library, Steam entries and non-Steam shortcuts alike.
 *
 * Returns [] when the store is missing or shaped unexpectedly, which the
 * callers treat as "nothing to do" rather than an error, since a backfill with
 * no library is indistinguishable from one that has already finished.
 */
export function getLibraryApps(): LibraryApp[] {
    const all = globalThis.collectionStore?.allAppsCollection?.allApps;
    if (!Array.isArray(all)) return [];

    const out: LibraryApp[] = [];
    const seen = new Set<number>();
    for (const raw of all) {
        const app = toLibraryApp(raw);
        // The same appid can appear more than once across collections.
        if (app && !seen.has(app.appId)) {
            seen.add(app.appId);
            out.push(app);
        }
    }
    return out;
}

/** True when the library store is readable at all, for a diagnostic line. */
export function isLibraryReadable(): boolean {
    return Array.isArray(
        globalThis.collectionStore?.allAppsCollection?.allApps
    );
}

/**
 * Apps that have appeared since the recorded snapshot.
 *
 * A null snapshot means this plugin has never looked, and returns nothing on
 * purpose. Without that, a first run would be indistinguishable from adding the
 * entire library at once and would fire a request for every game -- the exact
 * unprompted traffic the manual button exists to avoid.
 */
export function selectNewApps<T extends { appId: number }>(
    apps: readonly T[],
    snapshot: readonly number[] | null
): T[] {
    if (snapshot === null) return [];
    const known = new Set(snapshot);
    return apps.filter((app) => !known.has(app.appId));
}

/**
 * Whether a library read looks settled enough to record or act on.
 *
 * `collectionStore` populates asynchronously after Steam starts, so an early
 * read returns a fraction of the library. Snapshotting that fraction makes
 * every remaining game look newly added on the next tick. Requiring two
 * consecutive reads to agree costs one extra tick and removes the whole class
 * of bug.
 */
export function isLibrarySettled(
    count: number,
    previousCount: number | null
): boolean {
    return count > 0 && previousCount === count;
}
