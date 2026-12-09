import localforage from 'localforage';
import { HLTBStyle } from './useStyle';
import { HLTBOverride, HLTBStats, hydrateStats } from './GameInfoData';
import { StatPreferences } from './useStatPreferences';
import { HLTBAppearance, DEFAULT_APPEARANCE } from '../services/appearance';

/**
 * Deliberately still the original plugin's database name, even though this fork
 * renamed itself to coexist with it.
 *
 * The times in here were fetched one request at a time from a small
 * volunteer-run site, so throwing away a filled cache to get a tidier name
 * would be the wrong trade: keeping it means an existing install's history
 * carries straight over and nothing is re-fetched. The rows are a superset of
 * what the original wrote, and unknown fields are ignored on both sides.
 */
const database = 'hltb-for-deck';
export const styleKey = 'hltb-style';
export const hideDetailsKey = 'hltb-hide-details';
export const statPreferencesKey = 'hltb-stat-preferences';
export const appearanceKey = 'hltb-appearance';
export const overridesKey = 'hltb-overrides';
export const librarySnapshotKey = 'hltb-library-snapshot';
export const autoFetchKey = 'hltb-auto-fetch';

/**
 * Settings keys share one store with the per-game rows, which are keyed by a
 * bare appid. Anything enumerating games therefore has to exclude this prefix,
 * and no settings key may ever be added without it.
 */
const SETTINGS_PREFIX = 'hltb-';

/** Keys that must survive "clear cache" -- preferences and user corrections. */
const PRESERVED_KEYS = [
    styleKey,
    hideDetailsKey,
    statPreferencesKey,
    appearanceKey,
    overridesKey,
    autoFetchKey,
];

localforage.config({
    name: database,
});

export async function updateCache<T>(key: string, value: T) {
    await localforage.setItem(key, value);
}

export async function getCache<T>(key: string): Promise<T | null> {
    return await localforage.getItem<T>(key);
}

/** Appids that have a cached row, excluding the settings keys. */
export async function getCachedAppIds(): Promise<string[]> {
    const keys = await localforage.keys();
    return keys.filter((key) => !key.startsWith(SETTINGS_PREFIX));
}

/** Every cached game row, already brought up to the current shape. */
export async function getAllStats(): Promise<Record<string, HLTBStats>> {
    const appIds = await getCachedAppIds();
    const out: Record<string, HLTBStats> = {};
    await Promise.all(
        appIds.map(async (appId) => {
            const raw = await localforage.getItem<HLTBStats>(appId);
            if (raw) out[appId] = hydrateStats(raw);
        })
    );
    return out;
}

export async function getStats(appId: string): Promise<HLTBStats | null> {
    const raw = await localforage.getItem<HLTBStats>(appId);
    return raw ? hydrateStats(raw) : null;
}

export async function setShowHide(appId: string) {
    const stats = await localforage.getItem<HLTBStats>(appId);
    if (stats) {
        stats.showStats = !stats.showStats;
        await localforage.setItem(appId, stats);
    }
}

export async function getStyle(): Promise<HLTBStyle> {
    const hltbStyle = await localforage.getItem<HLTBStyle>(styleKey);
    return hltbStyle === null ? 'default' : hltbStyle;
}

export async function getPreference(): Promise<boolean> {
    const hideViewDetails = await localforage.getItem<boolean>(hideDetailsKey);
    return hideViewDetails === null ? false : hideViewDetails;
}

export async function getStatPreferences(): Promise<StatPreferences | null> {
    const preferences = await localforage.getItem<StatPreferences>(
        statPreferencesKey
    );
    return preferences;
}

export async function getAppearance(): Promise<HLTBAppearance> {
    const stored = await localforage.getItem<Partial<HLTBAppearance>>(
        appearanceKey
    );
    // Merged rather than returned as-is so a preference added in a later
    // version does not read back as undefined for existing users.
    return { ...DEFAULT_APPEARANCE, ...(stored ?? {}) };
}

/**
 * Whether the background watcher may fetch for newly added games.
 *
 * Off unless explicitly turned on. Anything that reaches the network on its own
 * at Steam startup has to be opt-in: the manual button covers the actual need,
 * and an automatic pass that misbehaves is very hard for a user to connect back
 * to a plugin.
 */
export async function getAutoFetch(): Promise<boolean> {
    return (await localforage.getItem<boolean>(autoFetchKey)) === true;
}

export async function getOverrides(): Promise<Record<string, HLTBOverride>> {
    const stored = await localforage.getItem<Record<string, HLTBOverride>>(
        overridesKey
    );
    return stored ?? {};
}

/**
 * Corrections are keyed by appid and, when known, by normalized title as well,
 * so one correction covers the same game as a Steam entry and as a non-Steam
 * shortcut, and survives the appid changing when a shortcut is recreated.
 */
export async function setOverride(
    keys: string[],
    override: HLTBOverride | null
): Promise<Record<string, HLTBOverride>> {
    const overrides = await getOverrides();
    for (const key of keys.filter(Boolean)) {
        if (override === null) {
            delete overrides[key];
        } else {
            overrides[key] = override;
        }
    }
    await localforage.setItem(overridesKey, overrides);
    return overrides;
}

/**
 * Drop cached game rows, keeping preferences and corrections.
 *
 * The previous implementation awaited nothing and passed the *promise* from
 * getStyle() to setItem. Promises are not structured-cloneable, so that write
 * threw and the style preference was silently lost on every cache clear; the
 * unawaited clear() could also race the write. Removing the game rows
 * individually avoids needing to restore anything at all.
 */
export const clearCache = async () => {
    const appIds = await getCachedAppIds();
    await Promise.all(appIds.map((appId) => localforage.removeItem(appId)));
};

/** Clear everything, preferences included. Separate so it cannot happen by accident. */
export const clearEverything = async () => {
    await localforage.clear();
};

export { PRESERVED_KEYS };
