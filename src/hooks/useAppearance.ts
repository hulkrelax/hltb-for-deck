import { useEffect, useState } from 'react';
import { appearanceKey, getAppearance, updateCache } from './Cache';
import { DEFAULT_APPEARANCE, HLTBAppearance } from '../services/appearance';

// Re-exported so existing imports from this module keep working.
export {
    DEFAULT_APPEARANCE,
    FONT_CHOICES,
    appearanceVars,
    normalizeHex,
    toRgba,
} from '../services/appearance';
export type { HLTBAppearance } from '../services/appearance';

export const useAppearance = () => {
    const [appearance, setAppearance] =
        useState<HLTBAppearance>(DEFAULT_APPEARANCE);
    useEffect(() => {
        const getData = async () => {
            setAppearance(await getAppearance());
        };
        getData();
    }, []);

    return appearance;
};

/**
 * Appearance plus a persisting updater, for the settings screen. Writes through
 * to storage inside the state update so the control and the stored value can
 * never disagree.
 */
export const useAppearanceState = (): [
    HLTBAppearance,
    (patch: Partial<HLTBAppearance>) => void,
    () => void
] => {
    const [appearance, setAppearance] =
        useState<HLTBAppearance>(DEFAULT_APPEARANCE);
    useEffect(() => {
        const getData = async () => {
            setAppearance(await getAppearance());
        };
        getData();
    }, []);

    const update = (patch: Partial<HLTBAppearance>) => {
        setAppearance((current) => {
            const next = { ...current, ...patch };
            void updateCache(appearanceKey, next);
            return next;
        });
    };

    const reset = () => {
        setAppearance(DEFAULT_APPEARANCE);
        void updateCache(appearanceKey, DEFAULT_APPEARANCE);
    };

    return [appearance, update, reset];
};
