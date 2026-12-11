import {
    ButtonItem,
    DialogButton,
    Dropdown,
    Focusable,
    PanelSection,
    PanelSectionRow,
    ServerAPI,
    SliderField,
    TextField,
} from 'decky-frontend-lib';
import { useState } from 'react';
import useLocalization from '../../hooks/useLocalization';
import {
    DataFilter,
    InstallFilter,
    LibraryRow,
    SortDirection,
    SortKey,
    SourceFilter,
} from '../../services/librarySort';
import { useLibraryRows } from './useLibraryRows';
import { LibraryRowItem } from './LibraryRowItem';
import { FixMatchDialog } from './FixMatchDialog';

type LibraryPageProps = { serverApi: ServerAPI };

/** Hours shown on the range sliders. Above the top stop the range is unbounded. */
const MAX_RANGE_HOURS = 120;

/**
 * Rows rendered at once.
 *
 * Each row is a Focusable, and every one registers with Steam's gamepad
 * navigation tree. A few hundred at once is slow enough to lock up the UI, so
 * the list is capped and extended on request rather than virtualised, which
 * would mean reimplementing focus handling.
 */
const PAGE_SIZE = 50;

export const LibraryPage = ({ serverApi }: LibraryPageProps) => {
    const lang = useLocalization();
    const {
        rows,
        totalApps,
        filters,
        update,
        reset,
        refresh,
        loading,
        readable,
    } = useLibraryRows();
    const [fixing, setFixing] = useState<LibraryRow | null>(null);
    const [shown, setShown] = useState(PAGE_SIZE);

    // Any filter change should start from the top of the list again.
    const updateFilters = (patch: Parameters<typeof update>[0]) => {
        setShown(PAGE_SIZE);
        update(patch);
    };

    const visible = rows.slice(0, shown);

    const sortOptions: { data: SortKey; label: string }[] = [
        { data: 'main', label: lang('mainStory') },
        { data: 'mainPlus', label: lang('mainPlusExtras') },
        { data: 'complete', label: lang('completionist') },
        { data: 'allStyles', label: lang('allStyles') },
        { data: 'name', label: lang('sortByName') },
    ];
    const directionOptions: { data: SortDirection; label: string }[] = [
        { data: 'asc', label: lang('shortestFirst') },
        { data: 'desc', label: lang('longestFirst') },
    ];
    const dataOptions: { data: DataFilter; label: string }[] = [
        { data: 'all', label: lang('filterAll') },
        { data: 'with-data', label: lang('filterWithData') },
        { data: 'without-data', label: lang('filterWithoutData') },
    ];
    const installOptions: { data: InstallFilter; label: string }[] = [
        { data: 'all', label: lang('filterAll') },
        { data: 'installed', label: lang('filterInstalled') },
    ];
    const sourceOptions: { data: SourceFilter; label: string }[] = [
        { data: 'all', label: lang('filterAll') },
        { data: 'steam', label: lang('filterSteam') },
        { data: 'shortcut', label: lang('filterShortcut') },
    ];

    const maxSliderValue = Number.isFinite(filters.maxHours)
        ? Math.min(MAX_RANGE_HOURS, filters.maxHours)
        : MAX_RANGE_HOURS;

    return (
        <div style={{ margin: '0 1.5em', paddingBottom: '2em' }}>
            {fixing && (
                <FixMatchDialog
                    serverApi={serverApi}
                    row={fixing}
                    onClose={() => setFixing(null)}
                    onSaved={() => {
                        setFixing(null);
                        void refresh();
                    }}
                />
            )}

            <PanelSection title={lang('sortAndFilter')}>
                <PanelSectionRow>
                    <Focusable style={{ display: 'flex', gap: '0.5em' }}>
                        <Dropdown
                            rgOptions={sortOptions}
                            selectedOption={filters.sortKey}
                            onChange={(o) => updateFilters({ sortKey: o.data })}
                            strDefaultLabel={lang('sortBy')}
                        />
                        <Dropdown
                            rgOptions={directionOptions}
                            selectedOption={filters.direction}
                            onChange={(o) =>
                                updateFilters({ direction: o.data })
                            }
                            strDefaultLabel={lang('sortDirection')}
                        />
                    </Focusable>
                </PanelSectionRow>
                <PanelSectionRow>
                    <TextField
                        label={lang('searchTitles')}
                        value={filters.search}
                        bShowClearAction={true}
                        onChange={(e) =>
                            updateFilters({
                                search: String(e?.target?.value ?? ''),
                            })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <Focusable style={{ display: 'flex', gap: '0.5em' }}>
                        <Dropdown
                            rgOptions={dataOptions}
                            selectedOption={filters.data}
                            onChange={(o) => updateFilters({ data: o.data })}
                            strDefaultLabel={lang('filterData')}
                        />
                        <Dropdown
                            rgOptions={installOptions}
                            selectedOption={filters.install}
                            onChange={(o) => updateFilters({ install: o.data })}
                            strDefaultLabel={lang('filterInstall')}
                        />
                        <Dropdown
                            rgOptions={sourceOptions}
                            selectedOption={filters.source}
                            onChange={(o) => updateFilters({ source: o.data })}
                            strDefaultLabel={lang('filterSource')}
                        />
                    </Focusable>
                </PanelSectionRow>
                {filters.sortKey !== 'name' && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('minHours')}
                            description={`${filters.minHours} ${lang('hours')}`}
                            value={filters.minHours}
                            min={0}
                            max={MAX_RANGE_HOURS}
                            step={1}
                            showValue={false}
                            onChange={(minHours: number) =>
                                updateFilters({ minHours })
                            }
                        />
                    </PanelSectionRow>
                )}
                {filters.sortKey !== 'name' && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('maxHours')}
                            description={
                                maxSliderValue >= MAX_RANGE_HOURS
                                    ? lang('noUpperLimit')
                                    : `${maxSliderValue} ${lang('hours')}`
                            }
                            value={maxSliderValue}
                            min={0}
                            max={MAX_RANGE_HOURS}
                            step={1}
                            showValue={false}
                            onChange={(value: number) =>
                                update({
                                    // The top stop means "no limit" rather than
                                    // exactly 120 hours, so a long game is never
                                    // silently excluded by a slider at its end.
                                    maxHours:
                                        value >= MAX_RANGE_HOURS
                                            ? Number.POSITIVE_INFINITY
                                            : value,
                                })
                            }
                        />
                    </PanelSectionRow>
                )}
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={reset}>
                        {lang('resetFilters')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection
                title={`${lang('games')} (${visible.length}/${
                    rows.length
                } of ${totalApps})`}
            >
                {!readable && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>
                            {lang('libraryUnreadable')}
                        </div>
                    </PanelSectionRow>
                )}
                {loading && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>{lang('loading')}</div>
                    </PanelSectionRow>
                )}
                {!loading && readable && rows.length === 0 && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>{lang('noMatches')}</div>
                    </PanelSectionRow>
                )}

                {/* Column key, so four numeric columns are readable. */}
                {rows.length > 0 && (
                    <PanelSectionRow>
                        <div
                            style={{
                                display: 'flex',
                                gap: '0.75em',
                                padding: '0 0.6em',
                                fontSize: '0.75em',
                                textTransform: 'uppercase',
                                opacity: 0.6,
                            }}
                        >
                            <div style={{ flex: '1 1 auto' }}>
                                {lang('games')}
                            </div>
                            <div
                                style={{
                                    minWidth: '4.5em',
                                    textAlign: 'right',
                                }}
                            >
                                {lang('mainShort')}
                            </div>
                            <div
                                style={{
                                    minWidth: '4.5em',
                                    textAlign: 'right',
                                }}
                            >
                                {lang('mainPlusShort')}
                            </div>
                            <div
                                style={{
                                    minWidth: '4.5em',
                                    textAlign: 'right',
                                }}
                            >
                                {lang('completeShort')}
                            </div>
                            <div
                                style={{
                                    minWidth: '4.5em',
                                    textAlign: 'right',
                                }}
                            >
                                {lang('allStylesShort')}
                            </div>
                        </div>
                    </PanelSectionRow>
                )}

                <Focusable style={{ display: 'flex', flexDirection: 'column' }}>
                    {visible.map((row) => (
                        <LibraryRowItem
                            key={row.app.appId}
                            row={row}
                            sortKey={filters.sortKey}
                            onFix={setFixing}
                        />
                    ))}
                </Focusable>

                <PanelSectionRow>
                    <Focusable style={{ display: 'flex', gap: '0.5em' }}>
                        {shown < rows.length && (
                            <DialogButton
                                onClick={() => setShown((n) => n + PAGE_SIZE)}
                            >
                                {lang('showMore')}
                            </DialogButton>
                        )}
                        <DialogButton onClick={() => void refresh()}>
                            {lang('refresh')}
                        </DialogButton>
                    </Focusable>
                </PanelSectionRow>
            </PanelSection>
        </div>
    );
};
