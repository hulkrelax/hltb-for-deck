import {
    ButtonItem,
    Navigation,
    PanelSection,
    PanelSectionRow,
    ProgressBarWithInfo,
    Router,
    ServerAPI,
} from 'decky-frontend-lib';
import { useEffect, useState } from 'react';
import useLocalization from '../../hooks/useLocalization';
import {
    BackfillProgress,
    cancel,
    runFullBackfill,
    subscribe,
} from '../../services/backfill';
import { LIBRARY_ROUTE } from '../../routes';

type BackfillSectionProps = { serverApi: ServerAPI };

/**
 * Entry point for the library page and the bulk fetch.
 *
 * The fetch is deliberately a button rather than something that happens on
 * load: it is one request per game against a small volunteer-run site, and
 * several hundred unprompted requests is not a reasonable thing for a plugin to
 * do on install. Newly added games are handled automatically because that is a
 * handful of requests, not hundreds.
 */
export const BackfillSection = ({ serverApi }: BackfillSectionProps) => {
    const lang = useLocalization();
    const [progress, setProgress] = useState<BackfillProgress | null>(null);

    useEffect(() => subscribe(setProgress), []);

    const running = progress?.running ?? false;
    const percent =
        progress && progress.total > 0
            ? Math.round((progress.done / progress.total) * 100)
            : 0;

    const openLibrary = () => {
        Navigation.Navigate(LIBRARY_ROUTE);
        // Without this the QAM stays over the page it just navigated to.
        Router.CloseSideMenus();
    };

    return (
        <PanelSection title={lang('hltbLibrary')}>
            <PanelSectionRow>
                <ButtonItem layout="below" onClick={openLibrary}>
                    {lang('openLibraryPage')}
                </ButtonItem>
            </PanelSectionRow>

            {running && progress && (
                <PanelSectionRow>
                    <ProgressBarWithInfo
                        nProgress={percent}
                        sOperationText={`${lang('fetchProgress')} ${
                            progress.done
                        }/${progress.total}`}
                        description={progress.current}
                    />
                </PanelSectionRow>
            )}

            {!running && progress && progress.total > 0 && (
                <PanelSectionRow>
                    <div style={{ fontSize: '0.9em', opacity: 0.8 }}>
                        {progress.cancelled
                            ? lang('fetchCancelled')
                            : lang('fetchDone')}
                        {`: ${progress.done}/${progress.total}`}
                        {progress.missed > 0
                            ? `, ${progress.missed} ${lang('fetchMissed')}`
                            : ''}
                    </div>
                </PanelSectionRow>
            )}

            <PanelSectionRow>
                <ButtonItem
                    layout="below"
                    description={lang('fetchAllDataDesc')}
                    onClick={() =>
                        running ? cancel() : void runFullBackfill(serverApi)
                    }
                >
                    {running ? lang('fetchCancel') : lang('fetchAllData')}
                </ButtonItem>
            </PanelSectionRow>
        </PanelSection>
    );
};
