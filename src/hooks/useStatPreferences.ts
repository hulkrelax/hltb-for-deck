import { useEffect, useState } from 'react';
import { getStatPreferences, statPreferencesKey, updateCache } from './Cache';

export type StatPreferences = {
    showMain: boolean;
    showMainPlus: boolean;
    showComplete: boolean;
    showAllStyles: boolean;
};

export const DEFAULT_STAT_PREFERENCES: StatPreferences = {
    showMain: true,
    showMainPlus: true,
    showComplete: true,
    showAllStyles: true,
};

/**
 * Read-only view, for the stats block itself.
 *
 * Also returns `setPreferences` so a settings screen can persist a change and
 * re-render from the same state. The toggles previously assigned straight onto
 * this object -- `preferences.showMain = !preferences.showMain` -- which saved
 * the new value but left the state reference unchanged, so the switch did not
 * move until the panel was reopened.
 */
export const useStatPreferences = () => {
    const [statPrefs, setStatPrefs] = useState<StatPreferences>(
        DEFAULT_STAT_PREFERENCES
    );
    useEffect(() => {
        const getData = async () => {
            const prefs = await getStatPreferences();
            if (prefs !== null) setStatPrefs({ ...prefs });
        };
        getData();
    }, []);

    const setPreferences = (patch: Partial<StatPreferences>) => {
        setStatPrefs((current) => {
            const next = { ...current, ...patch };
            void updateCache(statPreferencesKey, next);
            return next;
        });
    };

    return { ...statPrefs, setPreferences };
};
