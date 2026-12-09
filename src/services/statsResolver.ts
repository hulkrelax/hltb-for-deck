import type { ServerAPI } from 'decky-frontend-lib';
import {
    HLTBOverride,
    HLTBStats,
    STATS_SCHEMA,
    secondsToDisplay,
} from '../hooks/GameInfoData';
import { GameStatsData, lookupById, lookupGame } from './hltbClient';
import { normalizeTitle } from './matcher';

/**
 * How long a cached row stays fresh.
 *
 * Two clocks, because the two callers want different things. A game you are
 * looking at is worth re-checking fairly often -- its HLTB page may have gained
 * submissions since. A row the backfill wrote is not: refreshing a 500-game
 * library on the twelve-hour clock would mean hundreds of requests twice a day
 * for times that move by minutes per year.
 */
export const INTERACTIVE_TTL_HOURS = 12;
export const BACKFILL_TTL_HOURS = 24 * 30;

/** True when a cached row should be re-fetched. */
export function isStale(stats: HLTBStats, now: Date = new Date()): boolean {
    const updated =
        stats.lastUpdatedAt instanceof Date
            ? stats.lastUpdatedAt
            : new Date(stats.lastUpdatedAt ?? 0);
    const elapsedHours =
        Math.abs(now.getTime() - updated.getTime()) / (60 * 60 * 1000);
    const ttl = stats.fromBackfill ? BACKFILL_TTL_HOURS : INTERACTIVE_TTL_HOURS;
    return elapsedHours > ttl;
}

/**
 * Whether a row with no times is worth asking about again.
 *
 * A game HLTB has never heard of under any name is not going to appear because
 * a backfill ran twice, and the user marking it as absent is final. A row that
 * only failed the confidence threshold is worth another look, since the title
 * may now match better or the candidate set may have changed.
 */
export function shouldRetry(stats: HLTBStats | null | undefined): boolean {
    if (!stats) return true;
    if (stats.outcome === 'manual-none') return false;
    if (stats.outcome === 'no-results') return false;
    return true;
}

/** Keys a correction can be stored under, most specific first. */
export function overrideKeys(appId: number, rawTitle: string): string[] {
    const byName = normalizeTitle(rawTitle);
    return byName ? [`${appId}`, `name:${byName}`] : [`${appId}`];
}

function findOverride(
    overrides: Record<string, HLTBOverride>,
    appId: number,
    rawTitle: string
): HLTBOverride | undefined {
    for (const key of overrideKeys(appId, rawTitle)) {
        const found = overrides[key];
        if (found) return found;
    }
    return undefined;
}

function statsFromSeconds(
    seconds: {
        main: number;
        mainPlus: number;
        complete: number;
        allStyles: number;
    },
    base: Partial<HLTBStats>
): HLTBStats {
    return {
        mainStat: secondsToDisplay(seconds.main),
        mainPlusStat: secondsToDisplay(seconds.mainPlus),
        completeStat: secondsToDisplay(seconds.complete),
        allStylesStat: secondsToDisplay(seconds.allStyles),
        mainSeconds: seconds.main,
        mainPlusSeconds: seconds.mainPlus,
        completeSeconds: seconds.complete,
        allStylesSeconds: seconds.allStyles,
        lastUpdatedAt: new Date(),
        showStats: base.showStats ?? true,
        gameId: base.gameId,
        matchedName: base.matchedName,
        matchConfidence: base.matchConfidence,
        matchSource: base.matchSource,
        outcome: base.outcome,
        fromBackfill: base.fromBackfill,
        schema: STATS_SCHEMA,
    };
}

function statsFromGame(
    game: GameStatsData,
    base: Partial<HLTBStats>
): HLTBStats {
    return statsFromSeconds(
        {
            main: Math.max(0, game.comp_main),
            mainPlus: Math.max(0, game.comp_plus),
            complete: Math.max(0, game.comp_100),
            allStyles: Math.max(0, game.comp_all),
        },
        { ...base, gameId: game.game_id, matchedName: game.game_name }
    );
}

export type ResolveArgs = {
    serverApi: ServerAPI;
    appId: number;
    rawTitle: string;
    overrides: Record<string, HLTBOverride>;
    /** The cached row, so showStats and a previous match survive a refresh. */
    previous?: HLTBStats | null;
    /** Marks the written row as bulk-acquired, which gives it the long TTL. */
    fromBackfill?: boolean;
};

/**
 * Produce the stats row to store for one game.
 *
 * Order of authority: a manual correction, then HLTB. A correction is checked
 * first and never overwritten by a lookup, which is what makes it stick across
 * the periodic refresh.
 */
export async function resolveStats({
    serverApi,
    appId,
    rawTitle,
    overrides,
    previous,
    fromBackfill,
}: ResolveArgs): Promise<HLTBStats> {
    const carried: Partial<HLTBStats> = {
        showStats: previous?.showStats ?? true,
        fromBackfill,
    };

    const override = findOverride(overrides, appId, rawTitle);

    if (override?.noEntry) {
        return statsFromSeconds(
            { main: 0, mainPlus: 0, complete: 0, allStyles: 0 },
            { ...carried, outcome: 'manual-none', matchSource: 'manual-times' }
        );
    }

    if (
        override &&
        (override.mainSeconds ||
            override.mainPlusSeconds ||
            override.completeSeconds ||
            override.allStylesSeconds)
    ) {
        return statsFromSeconds(
            {
                main: override.mainSeconds ?? 0,
                mainPlus: override.mainPlusSeconds ?? 0,
                complete: override.completeSeconds ?? 0,
                allStyles: override.allStylesSeconds ?? 0,
            },
            {
                ...carried,
                outcome: 'matched',
                matchSource: 'manual-times',
                matchConfidence: 1,
            }
        );
    }

    if (override?.gameId) {
        const game = await lookupById(serverApi, override.gameId);
        if (game) {
            return statsFromGame(game, {
                ...carried,
                outcome: 'matched',
                matchSource: 'manual-link',
                matchConfidence: 1,
            });
        }
        // The linked id did not resolve; fall through to a normal search rather
        // than returning nothing, so a mistyped id is not a dead end.
    }

    const result = await lookupGame(serverApi, rawTitle, appId);
    if (result.outcome === 'matched' && result.game) {
        return statsFromGame(result.game, {
            ...carried,
            outcome: 'matched',
            matchSource: result.source,
            matchConfidence: result.confidence,
        });
    }

    return statsFromSeconds(
        { main: 0, mainPlus: 0, complete: 0, allStyles: 0 },
        { ...carried, outcome: result.outcome }
    );
}
