import { useCallback, useEffect, useMemo, useState } from 'react';
import { getAllStats } from '../../hooks/Cache';
import { HLTBStats } from '../../hooks/GameInfoData';
import {
    getLibraryApps,
    isLibraryReadable,
    LibraryApp,
} from '../../services/library';
import {
    DEFAULT_FILTERS,
    LibraryFilters,
    LibraryRow,
    prepareRows,
} from '../../services/librarySort';

/**
 * The library joined with cached HLTB times, filtered and sorted.
 *
 * Reads the library and the cache once per refresh rather than per keystroke:
 * filtering and sorting are pure and run against the in-memory snapshot, so
 * dragging a slider does not re-read IndexedDB for several hundred games.
 */
export const useLibraryRows = () => {
    const [apps, setApps] = useState<LibraryApp[]>([]);
    const [stats, setStats] = useState<Record<string, HLTBStats>>({});
    const [filters, setFilters] = useState<LibraryFilters>(DEFAULT_FILTERS);
    const [loading, setLoading] = useState(true);
    const [readable, setReadable] = useState(true);

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            setReadable(isLibraryReadable());
            setApps(getLibraryApps());
            setStats(await getAllStats());
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const rows: LibraryRow[] = useMemo(
        () => prepareRows(apps, stats, filters),
        [apps, stats, filters]
    );

    const update = useCallback((patch: Partial<LibraryFilters>) => {
        setFilters((current) => ({ ...current, ...patch }));
    }, []);

    return {
        rows,
        totalApps: apps.length,
        filters,
        update,
        reset: () => setFilters(DEFAULT_FILTERS),
        refresh,
        loading,
        readable,
    };
};
