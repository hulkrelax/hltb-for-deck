import type { HLTBStats } from '../hooks/GameInfoData';
import type { LibraryApp } from './library';

/**
 * Ordering and filtering a library by HLTB time.
 *
 * Pure, so the awkward decisions are testable: what to do with games that have
 * no time, and how to keep the order stable when many games share one.
 */

export type SortKey = 'main' | 'mainPlus' | 'complete' | 'allStyles' | 'name';

export type SortDirection = 'asc' | 'desc';

export type DataFilter = 'all' | 'with-data' | 'without-data';

export type InstallFilter = 'all' | 'installed';

export type SourceFilter = 'all' | 'steam' | 'shortcut';

export type LibraryFilters = {
    sortKey: SortKey;
    direction: SortDirection;
    data: DataFilter;
    install: InstallFilter;
    source: SourceFilter;
    /** Inclusive bounds in hours. 0 and Infinity mean unbounded. */
    minHours: number;
    maxHours: number;
    /** Case-insensitive substring of the title. */
    search: string;
};

export const DEFAULT_FILTERS: LibraryFilters = {
    sortKey: 'main',
    direction: 'asc',
    data: 'all',
    install: 'all',
    source: 'all',
    minHours: 0,
    maxHours: Number.POSITIVE_INFINITY,
    search: '',
};

export type LibraryRow = {
    app: LibraryApp;
    stats: HLTBStats | null;
};

const SECONDS_FIELD: Record<
    Exclude<SortKey, 'name'>,
    keyof Pick<
        HLTBStats,
        | 'mainSeconds'
        | 'mainPlusSeconds'
        | 'completeSeconds'
        | 'allStylesSeconds'
    >
> = {
    main: 'mainSeconds',
    mainPlus: 'mainPlusSeconds',
    complete: 'completeSeconds',
    allStyles: 'allStylesSeconds',
};

/** Seconds for a row under the chosen key, or 0 when unknown. */
export function secondsFor(row: LibraryRow, key: SortKey): number {
    if (key === 'name') return 0;
    const value = row.stats?.[SECONDS_FIELD[key]];
    return typeof value === 'number' && value > 0 ? value : 0;
}

export function hasTime(row: LibraryRow, key: SortKey): boolean {
    if (key === 'name') return true;
    return secondsFor(row, key) > 0;
}

/** Any usable time at all, for the with/without-data filter. */
export function hasAnyTime(row: LibraryRow): boolean {
    return (
        secondsFor(row, 'main') > 0 ||
        secondsFor(row, 'mainPlus') > 0 ||
        secondsFor(row, 'complete') > 0 ||
        secondsFor(row, 'allStyles') > 0
    );
}

export function applyFilters(
    rows: readonly LibraryRow[],
    filters: LibraryFilters
): LibraryRow[] {
    const needle = filters.search.trim().toLowerCase();
    const minSeconds = Math.max(0, filters.minHours) * 3600;
    const maxSeconds = Number.isFinite(filters.maxHours)
        ? filters.maxHours * 3600
        : Number.POSITIVE_INFINITY;
    const bounded = minSeconds > 0 || Number.isFinite(maxSeconds);

    return rows.filter((row) => {
        if (needle && !row.app.title.toLowerCase().includes(needle)) {
            return false;
        }
        if (filters.install === 'installed' && !row.app.installed) return false;
        if (filters.source === 'steam' && row.app.isShortcut) return false;
        if (filters.source === 'shortcut' && !row.app.isShortcut) return false;

        const any = hasAnyTime(row);
        if (filters.data === 'with-data' && !any) return false;
        if (filters.data === 'without-data' && any) return false;

        /*
          A time range can only speak about games that have a time. Treating an
          unknown as 0 would sweep every unmatched game into "under 5 hours",
          which is the most misleading thing this screen could do, so they are
          excluded from a bounded range instead.
        */
        if (bounded && filters.sortKey !== 'name') {
            const seconds = secondsFor(row, filters.sortKey);
            if (seconds <= 0) return false;
            if (seconds < minSeconds) return false;
            if (seconds > maxSeconds) return false;
        }

        return true;
    });
}

/**
 * Sort rows, keeping games with no time at the end in both directions.
 *
 * Unknown is not "zero hours": sorting ascending would otherwise open with
 * every game the matcher failed on, burying the short games the user asked to
 * see. Title is the tiebreak so equal times do not shuffle between renders.
 */
export function sortRows(
    rows: readonly LibraryRow[],
    filters: LibraryFilters
): LibraryRow[] {
    const factor = filters.direction === 'asc' ? 1 : -1;
    const byTitle = (a: LibraryRow, b: LibraryRow) =>
        a.app.title.localeCompare(b.app.title, undefined, {
            sensitivity: 'base',
        });

    return [...rows].sort((a, b) => {
        if (filters.sortKey === 'name') {
            return byTitle(a, b) * factor;
        }

        const aHas = hasTime(a, filters.sortKey);
        const bHas = hasTime(b, filters.sortKey);
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (!aHas) return byTitle(a, b);

        const difference =
            secondsFor(a, filters.sortKey) - secondsFor(b, filters.sortKey);
        return difference !== 0 ? difference * factor : byTitle(a, b);
    });
}

export function buildRows(
    apps: readonly LibraryApp[],
    stats: Record<string, HLTBStats>
): LibraryRow[] {
    return apps.map((app) => ({
        app,
        stats: stats[`${app.appId}`] ?? null,
    }));
}

/** Filter then sort, which is the only order that makes the range meaningful. */
export function prepareRows(
    apps: readonly LibraryApp[],
    stats: Record<string, HLTBStats>,
    filters: LibraryFilters
): LibraryRow[] {
    return sortRows(applyFilters(buildRows(apps, stats), filters), filters);
}
