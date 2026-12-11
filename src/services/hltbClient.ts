import type { ServerAPI, ServerResponse } from 'decky-frontend-lib';
import {
    MatchOutcome,
    MatchSource,
    pickBestMatch,
    queryVariants,
} from './matcher';

/** One row of HLTB's search response. */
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

type HLTBResult = { body: string; status: number };

const SEARCH_URL = 'https://howlongtobeat.com/api/search';

/**
 * Minimum gap between requests to HowLongToBeat.
 *
 * Not a tuning knob. HLTB is a small, volunteer-run site with no bulk endpoint,
 * so filling a 500-game library means 500 separate searches. Pacing them is the
 * difference between being a guest and being a problem, and a backfill that
 * takes eight minutes in the background costs the user nothing.
 */
export const MIN_REQUEST_GAP_MS = 1000;

/**
 * Everything goes through one serial queue.
 *
 * There are two callers -- the stats block on a game's page and the library
 * backfill -- and before this they fetched independently. Opening a game while
 * a backfill ran produced two concurrent requests and defeated the pacing, so
 * the limiter has to live below both of them rather than inside either.
 */
let queueTail: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Run `task` after every previously queued task, respecting the pacing gap. */
export function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(async () => {
        const since = Date.now() - lastRequestAt;
        if (since < MIN_REQUEST_GAP_MS) {
            await delay(MIN_REQUEST_GAP_MS - since);
        }
        lastRequestAt = Date.now();
        return task();
    });
    // The tail must not reject, or one failure would wedge the whole queue.
    queueTail = run.catch(() => undefined);
    return run;
}

function searchBody(terms: string[]) {
    return {
        searchType: 'games',
        searchTerms: terms,
        searchPage: 1,
        size: 50,
        searchOptions: {
            games: {
                userId: 0,
                platform: '',
                sortCategory: 'name',
                rangeCategory: 'main',
                rangeTime: { min: 0, max: 0 },
                gameplay: { perspective: '', flow: '', genre: '' },
                modifier: 'hide_dlc',
            },
            users: {},
            filter: '',
            sort: 0,
            randomizer: 0,
        },
    };
}

/** One search request. Returns [] for any non-200 or unparseable response. */
async function search(
    serverApi: ServerAPI,
    terms: string[]
): Promise<GameStatsData[]> {
    const res: ServerResponse<HLTBResult> =
        await serverApi.fetchNoCors<HLTBResult>(SEARCH_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Origin: 'https://howlongtobeat.com',
                Referer: 'https://howlongtobeat.com/',
                Authority: 'howlongtobeat.com',
                'User-Agent':
                    'Chrome: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.113 Safari/537.36',
            },
            //@ts-ignore the decky types omit `json`
            json: searchBody(terms),
        });
    const result = res.result as HLTBResult | undefined;
    if (!result || result.status !== 200) return [];
    try {
        const parsed: SearchResults = JSON.parse(result.body);
        return Array.isArray(parsed?.data) ? parsed.data : [];
    } catch {
        return [];
    }
}

export type LookupResult = {
    outcome: MatchOutcome;
    /** Present only when outcome is 'matched'. */
    game?: GameStatsData;
    confidence?: number;
    source?: MatchSource;
    /** Candidates from the last query that returned any, for the fix-match UI. */
    candidates: GameStatsData[];
};

/**
 * Resolve a library title to a HLTB record.
 *
 * Tries each query variant in turn and stops at the first that returns
 * candidates, which is what rescues titles whose edition suffix or launcher tag
 * previously sank the search. Distinguishes "HLTB knows nothing by any name"
 * from "candidates existed but none were close enough", because only the second
 * is worth re-trying when the matcher improves or the user corrects it.
 */
export async function lookupGame(
    serverApi: ServerAPI,
    rawTitle: string,
    appId: number
): Promise<LookupResult> {
    const variants = queryVariants(rawTitle);
    if (!variants.length) return { outcome: 'no-results', candidates: [] };

    for (const variant of variants) {
        const terms = variant.split(' ').filter(Boolean);
        if (!terms.length) continue;
        const candidates = await enqueue(() => search(serverApi, terms));
        if (!candidates.length) continue;

        const match = pickBestMatch(rawTitle, appId, candidates);
        if (match) {
            return {
                outcome: 'matched',
                game: match.candidate,
                confidence: match.confidence,
                source: match.source,
                candidates,
            };
        }
        // Candidates existed but none were close enough. Keep looking with the
        // remaining, broader variants before giving up.
        if (variant === variants[variants.length - 1]) {
            return { outcome: 'below-threshold', candidates };
        }
    }
    return { outcome: 'no-results', candidates: [] };
}

/** Fetch one specific HLTB game by id, for a manual correction. */
export async function lookupById(
    serverApi: ServerAPI,
    gameId: number
): Promise<GameStatsData | null> {
    // HLTB has no id endpoint on the search API, so the id is searched for and
    // matched exactly. Searching the bare number reliably surfaces it.
    const candidates = await enqueue(() => search(serverApi, [String(gameId)]));
    return candidates.find((c) => c.game_id === gameId) ?? null;
}
