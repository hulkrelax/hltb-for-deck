/**
 * Look of the stats block.
 *
 * Every value here was previously hardcoded in the stylesheet. They are applied
 * as CSS custom properties on the wrapper element rather than by regenerating
 * the stylesheet, so there is still exactly one injected <style> and changing a
 * size does not re-inject it.
 */
export type HLTBAppearance = {
    /** Size of the times themselves, in px. */
    fontSize: number;
    /** Size of the uppercase labels under them, in px. */
    labelFontSize: number;
    /** '' inherits the Steam UI font. */
    fontFamily: string;
    /** '#RRGGBB'. Combined with backgroundOpacity into an rgba() fill. */
    backgroundColor: string;
    /** 0-100. 0 removes the panel fill entirely. */
    backgroundOpacity: number;
    /** '' inherits the surrounding text colour. */
    textColor: string;
    /** '' inherits; otherwise the uppercase labels get their own colour. */
    labelColor: string;
    cornerRadius: number;
    /** Space between rows in the vertical layout, in px. */
    rowGap: number;
};

/** Matches the values the original stylesheet hardcoded, so nothing moves. */
export const DEFAULT_APPEARANCE: HLTBAppearance = {
    fontSize: 16,
    labelFontSize: 10,
    fontFamily: '',
    backgroundColor: '#0E141B',
    backgroundOpacity: 50,
    textColor: '',
    labelColor: '',
    cornerRadius: 0,
    rowGap: 2,
};

/** Fonts known to exist in the Steam client UI. */
export const FONT_CHOICES = [
    { value: '', label: 'Default' },
    { value: '"Motiva Sans", sans-serif', label: 'Motiva Sans' },
    { value: 'Arial, sans-serif', label: 'Arial' },
    { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet MS' },
    { value: 'Georgia, serif', label: 'Georgia' },
    { value: '"Courier New", monospace', label: 'Courier New' },
] as const;

/** '#RRGGBB' + 0-100 -> 'rgba(r, g, b, a)'. Invalid hex falls back to the default. */
export function toRgba(hex: string, opacityPercent: number): string {
    const clean = String(hex ?? '')
        .trim()
        .replace(/^#/, '');
    const expanded =
        clean.length === 3
            ? clean
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : clean;
    const valid = /^[0-9a-fA-F]{6}$/.test(expanded)
        ? expanded
        : DEFAULT_APPEARANCE.backgroundColor.replace('#', '');
    const red = Number.parseInt(valid.slice(0, 2), 16);
    const green = Number.parseInt(valid.slice(2, 4), 16);
    const blue = Number.parseInt(valid.slice(4, 6), 16);
    const alpha = Math.min(100, Math.max(0, opacityPercent)) / 100;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** '#rgb'/'rgb'/'#rrggbb'/'rrggbb' -> '#RRGGBB', or null when unusable. */
export function normalizeHex(raw: string): string | null {
    const text = String(raw ?? '')
        .trim()
        .replace(/^#/, '');
    const expanded =
        text.length === 3
            ? text
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : text;
    return /^[0-9a-fA-F]{6}$/.test(expanded)
        ? `#${expanded.toUpperCase()}`
        : null;
}

/**
 * The custom properties the stylesheet reads. Returned as a plain object so it
 * can go straight into a style prop.
 */
export function appearanceVars(
    appearance: HLTBAppearance
): Record<string, string> {
    const vars: Record<string, string> = {
        '--hltb-font-size': `${appearance.fontSize}px`,
        '--hltb-label-font-size': `${appearance.labelFontSize}px`,
        '--hltb-background': toRgba(
            appearance.backgroundColor,
            appearance.backgroundOpacity
        ),
        '--hltb-corner-radius': `${appearance.cornerRadius}px`,
        '--hltb-row-gap': `${appearance.rowGap}px`,
        // 'inherit' keeps the Steam UI's own value when nothing is chosen.
        '--hltb-font-family': appearance.fontFamily || 'inherit',
        '--hltb-text-color': appearance.textColor || 'inherit',
        '--hltb-label-color': appearance.labelColor || 'inherit',
    };
    return vars;
}
