import { Focusable, Navigation, Router } from 'decky-frontend-lib';
import { LibraryRow, SortKey } from '../../services/librarySort';
import useLocalization from '../../hooks/useLocalization';

type LibraryRowItemProps = {
    row: LibraryRow;
    /** Highlighted because it is the column being sorted on. */
    sortKey: SortKey;
    onFix: (row: LibraryRow) => void;
};

const cell = (emphasis: boolean) => ({
    minWidth: '4.5em',
    textAlign: 'right' as const,
    fontVariantNumeric: 'tabular-nums' as const,
    fontWeight: emphasis ? 700 : 400,
    opacity: emphasis ? 1 : 0.7,
});

/**
 * One game. Activating it opens the game; the secondary action opens the
 * correction dialog, which is the only way to reach a mismatch from here.
 */
export const LibraryRowItem = ({
    row,
    sortKey,
    onFix,
}: LibraryRowItemProps) => {
    const lang = useLocalization();
    const { app, stats } = row;

    const open = () => {
        Navigation.Navigate(`/library/app/${app.appId}`);
        Router.CloseSideMenus();
    };

    /*
      A low-confidence match is worth showing rather than hiding. The time may
      well be from the wrong game, and the user is the only one who can tell --
      silently presenting it as fact is what the old matcher did wrong.
      0.95 rather than the accept floor: anything below an almost-exact title
      is worth a second look even though it was good enough to accept.
      */
    const uncertain =
        stats?.outcome === 'matched' &&
        typeof stats.matchConfidence === 'number' &&
        stats.matchConfidence < 0.95;
    const manual =
        stats?.matchSource === 'manual-times' ||
        stats?.matchSource === 'manual-link';
    const missing = stats?.outcome && stats.outcome !== 'matched';

    return (
        <Focusable
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75em',
                padding: '0.4em 0.6em',
                borderRadius: 4,
            }}
            onActivate={open}
            onSecondaryActionDescription={lang('fixMatch')}
            onSecondaryButton={() => onFix(row)}
        >
            <div
                style={{
                    flex: '1 1 auto',
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                }}
            >
                {app.title}
                {manual && (
                    <span style={{ opacity: 0.6, fontSize: '0.8em' }}>
                        {'  '}
                        {lang('manualBadge')}
                    </span>
                )}
                {uncertain && !manual && (
                    <span style={{ opacity: 0.6, fontSize: '0.8em' }}>
                        {'  '}
                        {lang('uncertainBadge')}
                    </span>
                )}
                {missing && (
                    <span style={{ opacity: 0.6, fontSize: '0.8em' }}>
                        {'  '}
                        {lang('noDataBadge')}
                    </span>
                )}
            </div>
            <div style={cell(sortKey === 'main')}>
                {stats?.mainStat ?? '--'}
            </div>
            <div style={cell(sortKey === 'mainPlus')}>
                {stats?.mainPlusStat ?? '--'}
            </div>
            <div style={cell(sortKey === 'complete')}>
                {stats?.completeStat ?? '--'}
            </div>
            <div style={cell(sortKey === 'allStyles')}>
                {stats?.allStylesStat ?? '--'}
            </div>
        </Focusable>
    );
};
