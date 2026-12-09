export type SearchResults = {
    category: string;
    color: string;
    count: number;
    data: GameStatsData[];
    pageCurrent: number;
    pageSize: number;
    pageTotal: number;
    title: string;
};

import type { MatchOutcome, MatchSource } from '../services/matcher';

/** Current cache shape. Entries written before sorting existed have none. */
export const STATS_SCHEMA = 2;

/** No stat is ever stored as 0 hours, so 0 unambiguously means "unknown". */
export const UNKNOWN_SECONDS = 0;

export type HLTBStats = {
    /**
     * Display strings, in hours to one decimal, or '--'. Retained as the
     * rendering source so existing cached entries keep working untouched.
     */
    mainStat: string;
    mainPlusStat: string;
    completeStat: string;
    allStylesStat: string;
    lastUpdatedAt: Date;
    gameId?: number;
    showStats: boolean;

    /**
     * Raw seconds, as HLTB reports them. Added for sorting: the display strings
     * are rounded and carry '--', so they cannot be ordered. 0 means unknown.
     */
    mainSeconds?: number;
    mainPlusSeconds?: number;
    completeSeconds?: number;
    allStylesSeconds?: number;

    /** How this row was resolved, for display and for selective re-tries. */
    matchedName?: string;
    matchConfidence?: number;
    matchSource?: MatchSource;
    outcome?: MatchOutcome;

    /**
     * Set when a bulk backfill wrote this row. Those are refreshed on a much
     * longer clock than a game you are actually looking at, because refreshing
     * a whole library every twelve hours would be hundreds of needless
     * requests for times that essentially never change.
     */
    fromBackfill?: boolean;

    schema?: number;
};

/** A user correction. Stored apart from the cache so a refresh cannot erase it. */
export type HLTBOverride = {
    /** Point the lookup at a specific HLTB game instead of searching. */
    gameId?: number;
    /** Times typed in by hand, in seconds, for games HLTB does not list. */
    mainSeconds?: number;
    mainPlusSeconds?: number;
    completeSeconds?: number;
    allStylesSeconds?: number;
    /** Marks a game as genuinely absent from HLTB, so it stops being retried. */
    noEntry?: boolean;
    updatedAt: Date;
};

/** Hours-to-one-decimal, or '--' when unknown. Mirrors the original format. */
export function secondsToDisplay(seconds: number | undefined): string {
    return seconds && seconds > 0 ? (seconds / 60 / 60).toFixed(1) : '--';
}

/** '12.5' -> 45000. Used only to upgrade rows written before STATS_SCHEMA 2. */
function displayToSeconds(display: string | undefined): number {
    const hours = Number.parseFloat(String(display ?? ''));
    return Number.isFinite(hours) && hours > 0
        ? Math.round(hours * 60 * 60)
        : UNKNOWN_SECONDS;
}

/**
 * Bring a stored entry up to the current shape.
 *
 * Two problems are handled here rather than at every call site. Older rows have
 * no seconds, so they are derived from the display strings -- lossy to one
 * decimal, which is irrelevant for ordering and avoids invalidating a cache
 * that took a long time to fill. And `lastUpdatedAt` is a Date only as long as
 * it travels through structured clone; anything that round-trips it through
 * JSON yields a string, which would make the staleness check throw.
 */
export function hydrateStats(raw: HLTBStats): HLTBStats {
    const lastUpdatedAt =
        raw.lastUpdatedAt instanceof Date
            ? raw.lastUpdatedAt
            : new Date(raw.lastUpdatedAt ?? 0);

    if (raw.schema === STATS_SCHEMA) {
        return { ...raw, lastUpdatedAt };
    }

    return {
        ...raw,
        lastUpdatedAt,
        mainSeconds: raw.mainSeconds ?? displayToSeconds(raw.mainStat),
        mainPlusSeconds:
            raw.mainPlusSeconds ?? displayToSeconds(raw.mainPlusStat),
        completeSeconds:
            raw.completeSeconds ?? displayToSeconds(raw.completeStat),
        allStylesSeconds:
            raw.allStylesSeconds ?? displayToSeconds(raw.allStylesStat),
        // An upgraded row that has any time clearly matched at some point; one
        // with none is left unset so the backfill can try it again.
        outcome:
            raw.outcome ??
            (displayToSeconds(raw.mainStat) ||
            displayToSeconds(raw.allStylesStat)
                ? 'matched'
                : undefined),
        schema: STATS_SCHEMA,
    };
}

export type GameStatsData = {
    count: number;
    game_id: number;
    game_name: string;
    game_name_date: number;
    game_alias: string;
    game_type: string;
    game_image: string;
    comp_lvl_combine: number;
    comp_lvl_sp: number;
    comp_lvl_co: number;
    comp_lvl_mp: number;
    comp_lvl_spd: number;
    comp_main: number;
    comp_plus: number;
    comp_100: number;
    comp_all: number;
    comp_main_count: number;
    comp_plus_count: number;
    comp_100_count: number;
    comp_all_count: number;
    invested_co: number;
    invested_mp: number;
    invested_co_count: number;
    invested_mp_count: number;
    count_comp: number;
    count_speedrun: number;
    count_backlog: number;
    count_review: number;
    review_score: number;
    count_playing: number;
    count_retired: number;
    profile_dev: string;
    profile_popular: number;
    profile_steam: number;
    profile_platform: string;
    release_world: number;
};
