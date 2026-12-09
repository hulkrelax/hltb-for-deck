import {
    DialogButton,
    Focusable,
    ModalRoot,
    PanelSection,
    PanelSectionRow,
    ServerAPI,
    Spinner,
    TextField,
} from 'decky-frontend-lib';
import { useEffect, useState } from 'react';
import useLocalization from '../../hooks/useLocalization';
import { LibraryRow } from '../../services/librarySort';
import { GameStatsData, lookupGame } from '../../services/hltbClient';
import { setOverride } from '../../hooks/Cache';
import { overrideKeys } from '../../services/statsResolver';
import { refreshOne } from '../../services/backfill';
import { hoursToSeconds, parseGameId } from '../../services/corrections';

type FixMatchDialogProps = {
    serverApi: ServerAPI;
    row: LibraryRow;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * Correct a game's HLTB data.
 *
 * Three routes, in descending order of how often they are the right answer:
 * pick the intended game from the candidates HLTB already returned, paste a
 * link to it, or type the times by hand for a game HLTB does not list at all.
 *
 * Corrections are stored apart from the stats cache and keyed by appid *and*
 * normalized title, so a refresh cannot erase them and a non-Steam shortcut
 * recreated under a new appid keeps its correction.
 */
export const FixMatchDialog = ({
    serverApi,
    row,
    onClose,
    onSaved,
}: FixMatchDialogProps) => {
    const lang = useLocalization();
    const [candidates, setCandidates] = useState<GameStatsData[] | null>(null);
    const [link, setLink] = useState('');
    const [manual, setManual] = useState({
        main: '',
        mainPlus: '',
        complete: '',
        allStyles: '',
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        const search = async () => {
            try {
                const result = await lookupGame(
                    serverApi,
                    row.app.title,
                    row.app.appId
                );
                if (!cancelled) setCandidates(result.candidates.slice(0, 10));
            } catch {
                if (!cancelled) setCandidates([]);
            }
        };
        void search();
        return () => {
            cancelled = true;
        };
    }, [serverApi, row.app.appId, row.app.title]);

    const keys = overrideKeys(row.app.appId, row.app.title);

    const save = async (override: Parameters<typeof setOverride>[1]) => {
        setBusy(true);
        setError('');
        try {
            await setOverride(keys, override);
            // Re-resolve immediately so the row reflects the choice without
            // waiting for the staleness clock.
            await refreshOne(serverApi, row.app);
            onSaved();
        } catch {
            setError(lang('saveFailed'));
            setBusy(false);
        }
    };

    const chooseCandidate = (candidate: GameStatsData) =>
        void save({ gameId: candidate.game_id, updatedAt: new Date() });

    const saveLink = () => {
        const gameId = parseGameId(link);
        if (!gameId) {
            setError(lang('badLink'));
            return;
        }
        void save({ gameId, updatedAt: new Date() });
    };

    const saveManual = () => {
        const seconds = {
            mainSeconds: hoursToSeconds(manual.main),
            mainPlusSeconds: hoursToSeconds(manual.mainPlus),
            completeSeconds: hoursToSeconds(manual.complete),
            allStylesSeconds: hoursToSeconds(manual.allStyles),
        };
        if (
            !seconds.mainSeconds &&
            !seconds.mainPlusSeconds &&
            !seconds.completeSeconds &&
            !seconds.allStylesSeconds
        ) {
            setError(lang('needOneTime'));
            return;
        }
        void save({ ...seconds, updatedAt: new Date() });
    };

    const markAbsent = () =>
        void save({ noEntry: true, updatedAt: new Date() });

    const clear = () => void save(null);

    return (
        <ModalRoot onCancel={onClose} onEscKeypress={onClose}>
            <h2 style={{ margin: '0 0 0.5em' }}>{row.app.title}</h2>
            {error && (
                <div style={{ color: '#ff6b6b', marginBottom: '0.5em' }}>
                    {error}
                </div>
            )}
            {busy && <Spinner />}

            <PanelSection title={lang('pickCorrectGame')}>
                {candidates === null && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>{lang('loading')}</div>
                    </PanelSectionRow>
                )}
                {candidates?.length === 0 && (
                    <PanelSectionRow>
                        <div style={{ opacity: 0.8 }}>
                            {lang('noCandidates')}
                        </div>
                    </PanelSectionRow>
                )}
                {candidates?.map((candidate) => (
                    <PanelSectionRow key={candidate.game_id}>
                        <Focusable
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: '0.75em',
                                padding: '0.3em 0',
                            }}
                            onActivate={() => chooseCandidate(candidate)}
                        >
                            <span>{candidate.game_name}</span>
                            <span style={{ opacity: 0.7 }}>
                                {(candidate.comp_main / 3600).toFixed(1)}{' '}
                                {lang('hours')}
                                {candidate.release_world
                                    ? `  ${candidate.release_world}`
                                    : ''}
                            </span>
                        </Focusable>
                    </PanelSectionRow>
                ))}
            </PanelSection>

            <PanelSection title={lang('linkByUrl')}>
                <PanelSectionRow>
                    <TextField
                        label={lang('hltbLink')}
                        description={lang('hltbLinkDesc')}
                        value={link}
                        placeholder="https://howlongtobeat.com/game/12345"
                        onChange={(e) =>
                            setLink(String(e?.target?.value ?? ''))
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <DialogButton onClick={saveLink}>
                        {lang('useThisLink')}
                    </DialogButton>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection title={lang('enterTimes')}>
                <PanelSectionRow>
                    <div style={{ opacity: 0.8, fontSize: '0.9em' }}>
                        {lang('enterTimesDesc')}
                    </div>
                </PanelSectionRow>
                {(
                    [
                        ['main', lang('mainStory')],
                        ['mainPlus', lang('mainPlusExtras')],
                        ['complete', lang('completionist')],
                        ['allStyles', lang('allStyles')],
                    ] as const
                ).map(([field, label]) => (
                    <PanelSectionRow key={field}>
                        <TextField
                            label={label}
                            value={manual[field]}
                            placeholder={lang('hours')}
                            onChange={(e) =>
                                setManual((current) => ({
                                    ...current,
                                    [field]: String(e?.target?.value ?? ''),
                                }))
                            }
                        />
                    </PanelSectionRow>
                ))}
                <PanelSectionRow>
                    <DialogButton onClick={saveManual}>
                        {lang('saveTimes')}
                    </DialogButton>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection>
                <PanelSectionRow>
                    <DialogButton onClick={markAbsent}>
                        {lang('markNoEntry')}
                    </DialogButton>
                </PanelSectionRow>
                <PanelSectionRow>
                    <DialogButton onClick={clear}>
                        {lang('clearCorrection')}
                    </DialogButton>
                </PanelSectionRow>
                <PanelSectionRow>
                    <DialogButton onClick={onClose}>
                        {lang('close')}
                    </DialogButton>
                </PanelSectionRow>
            </PanelSection>
        </ModalRoot>
    );
};
