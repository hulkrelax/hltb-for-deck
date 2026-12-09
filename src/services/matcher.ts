/**
 * Matching a Steam library title to a HowLongToBeat record.
 *
 * Kept pure -- no network, no React, no Steam globals -- because this is the
 * accuracy ceiling for everything built on top of it. Sorting a library by a
 * time is only as trustworthy as the match that produced it, so the rules here
 * need to be testable against a list of awkward names without a device.
 *
 * Two upstream behaviours this replaces:
 *
 *   1. The search sent every word of the title, so an edition suffix or a
 *      launcher tag ("(Epic)") could sink the whole query and return nothing.
 *      `queryVariants` degrades the query instead of giving up.
 *
 *   2. The fuzzy fallback accepted `possibleChoices[0]` with no threshold, so
 *      when the right game was absent it confidently returned a wrong one.
 *      `pickBestMatch` returns null below a confidence floor, because for
 *      sorting a missing row is far better than a wrong number.
 */

import { get as editDistance } from 'fast-levenshtein';

/** Where a match came from, for display and for deciding what to re-try. */
export type MatchSource =
    | 'steam-id' // HLTB's own profile_steam field agreed with the appid
    | 'name-exact' // normalized titles were identical
    | 'name-fuzzy' // accepted on edit distance
    | 'manual-link' // the user pointed us at a HLTB id
    | 'manual-times'; // the user typed the times in

/** Why a game has no stats, so a retry can be selective. */
export type MatchOutcome =
    | 'matched'
    | 'no-results' // HLTB returned nothing for any query variant
    | 'below-threshold' // candidates existed but none were close enough
    | 'manual-none'; // the user marked it as having no HLTB entry

/**
 * Minimum confidence to accept a fuzzy match. 0.75 means the edit distance may
 * be up to a quarter of the longer title. Tuned to let "mirrors edge" reach
 * "mirror's edge" while keeping unrelated same-franchise titles out.
 */
export const DEFAULT_CONFIDENCE_FLOOR = 0.75;

/**
 * Edition and re-release noise. Only multi-word phrases and unambiguous single
 * words are listed: stripping a bare "hd" or "collection" would damage real
 * titles such as "Kingdom Hearts HD 1.5" or "The Orange Collection", and the
 * cost of a too-long query is one extra variant, while the cost of a
 * too-short one is a wrong match.
 */
const EDITION_NOISE = [
    /\bgame of the year edition\b/g,
    /\bgoty edition\b/g,
    /\bgoty\b/g,
    /\b(?:definitive|complete|ultimate|deluxe|enhanced|special|gold|digital|standard|legacy|anniversary|royal|platinum)\s+edition\b/g,
    /\bremastered\b/g,
    /\bremaster\b/g,
    /\bdirectors cut\b/g,
    /\bdirector's cut\b/g,
    /\bredux\b/g,
    /\bedition\b/g,
];

/** Trailing platform/store tags and parenthetical notes: "(Epic)", "[Beta]". */
const BRACKETED = /[([{][^)\]}]*[)\]}]/g;

/** Trademark glyphs, stripped before anything else so they cannot split words. */
const TRADEMARKS = /[™®©]/g;

/**
 * Lowercase, de-accent and drop punctuation. Mirrors the original `normalize`
 * in src/utils.ts so cached names stay comparable, and is applied to both
 * sides of every comparison.
 */
export function normalizeTitle(raw: string): string {
    return String(raw ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9\-/\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Normalized, with edition noise and bracketed tails removed. */
export function cleanTitle(raw: string): string {
    let out = String(raw ?? '')
        .replace(TRADEMARKS, ' ')
        .replace(BRACKETED, ' ');
    out = normalizeTitle(out);
    for (const pattern of EDITION_NOISE) {
        out = out.replace(pattern, ' ');
    }
    // Removing "- Definitive Edition" leaves the dash behind, and a trailing
    // separator would be sent to HLTB as part of the query.
    return out
        .replace(/\s+/g, ' ')
        .replace(/^[\s\-/]+|[\s\-/]+$/g, '')
        .trim();
}

/**
 * The part before a subtitle separator. HLTB often files a game under its main
 * title alone, and the separator has to be found before `normalizeTitle`
 * removes the punctuation that marks it.
 */
export function withoutSubtitle(raw: string): string {
    const source = String(raw ?? '')
        .replace(TRADEMARKS, ' ')
        .replace(BRACKETED, ' ');
    const match = source.match(/^(.*?)(?::|\s[-–—]\s)/);
    if (!match) return '';
    const head = cleanTitle(match[1]);
    // A one-word head ("The", "Final") is too generic to search on.
    return head.split(' ').length >= 2 ? head : '';
}

/**
 * Queries to try in order, stopping at the first that returns candidates.
 * Always begins with the cleaned full title and never contains duplicates or
 * empty strings, so a caller can iterate it blindly.
 */
export function queryVariants(raw: string): string[] {
    const cleaned = cleanTitle(raw);
    const plain = normalizeTitle(raw);
    const head = withoutSubtitle(raw);
    const words = cleaned.split(' ').filter(Boolean);
    const firstFour = words.length > 4 ? words.slice(0, 4).join(' ') : '';

    const ordered = [cleaned, head, firstFour, plain];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const candidate of ordered) {
        if (candidate && !seen.has(candidate)) {
            seen.add(candidate);
            out.push(candidate);
        }
    }
    return out;
}

const ROMAN = new Map<string, number>([
    ['i', 1],
    ['ii', 2],
    ['iii', 3],
    ['iv', 4],
    ['v', 5],
    ['vi', 6],
    ['vii', 7],
    ['viii', 8],
    ['ix', 9],
    ['x', 10],
]);

/**
 * The sequel number a title ends with, or null. Both arabic and roman, since
 * HLTB and Steam disagree about which to use often enough to matter.
 */
export function sequelNumber(title: string): number | null {
    const words = normalizeTitle(title).split(' ').filter(Boolean);
    if (!words.length) return null;
    const last = words[words.length - 1];
    if (/^\d{1,2}$/.test(last)) return Number(last);
    const roman = ROMAN.get(last);
    return roman === undefined ? null : roman;
}

/**
 * Similarity in 0..1, where 1 is identical.
 *
 * The sequel penalty is the important part. On pure edit distance "portal" and
 * "portal 2" score 0.75 and would be accepted, which is exactly the mistake
 * that puts a 3-hour time on an 8-hour game. A disagreeing or missing sequel
 * number is treated as strong evidence against, not a rounding error.
 */
export function similarity(query: string, candidate: string): number {
    const a = normalizeTitle(query);
    const b = normalizeTitle(candidate);
    if (!a || !b) return 0;
    if (a === b) return 1;

    const longest = Math.max(a.length, b.length);
    const distance = editDistance(a, b, { useCollator: true });
    let score = Math.max(0, 1 - distance / longest);

    const queryNumber = sequelNumber(a);
    const candidateNumber = sequelNumber(b);
    if (queryNumber !== candidateNumber) {
        // Both numbered but different, or one numbered and the other not.
        score *= 0.4;
    }
    return score;
}

/** The subset of a HLTB search row this module needs. */
export type MatchCandidate = {
    game_id: number;
    game_name: string;
    profile_steam: number;
    comp_all_count: number;
};

export type MatchResult<T extends MatchCandidate> = {
    candidate: T;
    confidence: number;
    source: MatchSource;
};

/**
 * Best match for a title among HLTB candidates, or null if none is close
 * enough.
 *
 * Order matters: HLTB's own Steam appid is authoritative when present, an exact
 * normalized name is next, and only then is edit distance consulted. Ties on
 * distance are broken by how many people logged a completion, which favours the
 * canonical entry over a demo or a region variant.
 */
export function pickBestMatch<T extends MatchCandidate>(
    rawTitle: string,
    appId: number,
    candidates: readonly T[],
    confidenceFloor: number = DEFAULT_CONFIDENCE_FLOOR
): MatchResult<T> | null {
    if (!candidates.length) return null;

    if (appId > 0) {
        const bySteamId = candidates.find((c) => c.profile_steam === appId);
        if (bySteamId) {
            return {
                candidate: bySteamId,
                confidence: 1,
                source: 'steam-id',
            };
        }
    }

    const cleaned = cleanTitle(rawTitle);
    const plain = normalizeTitle(rawTitle);
    const byExactName = candidates.find((c) => {
        const name = normalizeTitle(c.game_name);
        return name === cleaned || name === plain;
    });
    if (byExactName) {
        return { candidate: byExactName, confidence: 1, source: 'name-exact' };
    }

    let best: MatchResult<T> | null = null;
    for (const candidate of candidates) {
        // Score against both forms and keep the kinder one: the cleaned title
        // helps when Steam carries an edition suffix, the plain one when the
        // edition word is genuinely part of the name.
        const confidence = Math.max(
            similarity(cleaned, candidate.game_name),
            similarity(plain, candidate.game_name)
        );
        if (!best || confidence > best.confidence) {
            best = { candidate, confidence, source: 'name-fuzzy' };
        } else if (
            confidence === best.confidence &&
            candidate.comp_all_count > best.candidate.comp_all_count
        ) {
            best = { candidate, confidence, source: 'name-fuzzy' };
        }
    }

    if (!best || best.confidence < confidenceFloor) return null;
    return best;
}
