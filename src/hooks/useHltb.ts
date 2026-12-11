import { ServerAPI } from 'decky-frontend-lib';
import { useState, useEffect } from 'react';
import { HLTBStats } from './GameInfoData';
import { getOverrides, getStats, updateCache } from './Cache';
import { resolveStats, isStale } from '../services/statsResolver';

export const EMPTY_STATS: HLTBStats = {
    mainStat: '--',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    gameId: undefined,
    lastUpdatedAt: new Date(),
    showStats: true,
};

/**
 * HLTB stats for one game, from cache when fresh and from the network when not.
 *
 * The fetching, matching and caching all live in services/statsResolver so the
 * same path serves the library backfill. This hook is only the React wrapper.
 */
const useHltb = (appId: number, game: string, serverApi: ServerAPI) => {
    const [stats, setStats] = useState<HLTBStats>(EMPTY_STATS);

    useEffect(() => {
        let cancelled = false;

        const getData = async () => {
            const cached = await getStats(`${appId}`);
            if (cached && !isStale(cached)) {
                if (!cancelled) setStats(cached);
                return;
            }
            // Show whatever is cached while the refresh runs, so a stale entry
            // does not flash back to '--'.
            if (cached && !cancelled) setStats(cached);

            const overrides = await getOverrides();
            const resolved = await resolveStats({
                serverApi,
                appId,
                rawTitle: game,
                overrides,
                previous: cached,
            });
            if (cancelled) return;
            setStats(resolved);
            await updateCache(`${appId}`, resolved);
        };

        if (appId) {
            void getData();
        }

        return () => {
            // The page can be left before a queued request runs; without this
            // the resolved stats would be written into an unmounted component.
            cancelled = true;
        };
    }, [appId, game, serverApi]);

    return {
        ...stats,
    };
};

export default useHltb;
