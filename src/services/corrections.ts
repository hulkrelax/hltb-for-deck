/**
 * Parsing user-entered corrections. Pure, so the input handling is testable.
 */

/** Hours as typed ('12.5', '12') to seconds. 0 means "not given". */
export function hoursToSeconds(raw: string): number {
    const hours = Number.parseFloat(String(raw ?? '').trim());
    return Number.isFinite(hours) && hours > 0 ? Math.round(hours * 3600) : 0;
}

/**
 * A HowLongToBeat game id from a bare number or a pasted page address.
 *
 * Accepting the full URL matters because that is what a user actually has: they
 * found the right game in a browser and copied the address bar.
 */
export function parseGameId(raw: string): number | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    const fromUrl = text.match(/howlongtobeat\.com\/game\/(\d+)/i);
    const digits = fromUrl ? fromUrl[1] : text.match(/^\d+$/)?.[0];
    if (!digits) return null;
    const id = Number(digits);
    return Number.isFinite(id) && id > 0 ? id : null;
}
