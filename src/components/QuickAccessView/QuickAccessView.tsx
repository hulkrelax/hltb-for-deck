import type { ServerAPI } from 'decky-frontend-lib';
import {
    PanelSection,
    PanelSectionRow,
    ButtonItem,
    Router,
    DropdownItem,
    ToggleField,
    SliderField,
} from 'decky-frontend-lib';
import {
    clearCache,
    hideDetailsKey,
    styleKey,
    updateCache,
} from '../../hooks/Cache';
import { usePreference, useStyle } from '../../hooks/useStyle';
import { useStatPreferences } from '../../hooks/useStatPreferences';
import useLocalization from '../../hooks/useLocalization';
import { useAppearanceState } from '../../hooks/useAppearance';
import { FONT_CHOICES, normalizeHex } from '../../services/appearance';
import { HexField } from './HexField';
import { BackfillSection } from './BackfillSection';

type QuickAccessViewProps = { serverApi: ServerAPI };

export const QuickAccessView = ({ serverApi }: QuickAccessViewProps) => {
    const handleClearCache = () => {
        void clearCache();
        Router.CloseSideMenus();
    };
    const style = useStyle();
    // probably overkill for something so simple but it's fine :)
    const hideDetails = usePreference();

    const preferences = useStatPreferences();
    const [appearance, setAppearance, resetAppearance] = useAppearanceState();

    const lang = useLocalization();

    const styleOptions = [
        { data: 0, label: lang('default'), value: 'default' },
        { data: 1, label: lang('clean'), value: 'clean' },
        { data: 2, label: lang('cleanLeft'), value: 'clean-left' },
        { data: 3, label: lang('cleanDefault'), value: 'clean-default' },
        { data: 4, label: lang('verticalRight'), value: 'vertical-right' },
        { data: 5, label: lang('verticalLeft'), value: 'vertical-left' },
    ] as const;

    /*
      The panel fill, corner radius and row spacing only have a visible effect
      on the floating layouts; the default style draws its own bar. Hiding them
      elsewhere keeps the panel from offering controls that appear to do
      nothing.
    */
    const isFloating =
        style === 'clean' ||
        style === 'clean-left' ||
        style === 'clean-default' ||
        style === 'vertical-right' ||
        style === 'vertical-left';
    const isVertical = style === 'vertical-right' || style === 'vertical-left';

    const fontOptions = FONT_CHOICES.map((choice, index) => ({
        data: index,
        label: choice.label,
    }));
    const selectedFont = Math.max(
        0,
        FONT_CHOICES.findIndex(
            (choice) => choice.value === appearance.fontFamily
        )
    );

    return (
        <>
            <BackfillSection serverApi={serverApi} />

            <PanelSection>
                <PanelSectionRow>
                    <DropdownItem
                        label={lang('hltbStyle')}
                        description={lang('cleanDesc')}
                        menuLabel={lang('hltbStyle')}
                        rgOptions={styleOptions.map((o) => ({
                            data: o.data,
                            label: o.label,
                        }))}
                        selectedOption={
                            styleOptions.find((o) => o.value === style)?.data ||
                            0
                        }
                        onChange={(newVal: { data: number; label: string }) => {
                            const newStyle =
                                styleOptions.find((o) => o.data === newVal.data)
                                    ?.value || 'default';
                            updateCache(styleKey, newStyle);
                        }}
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('hideViewDetails')}
                        description={lang('hideViewDetailsDesc')}
                        checked={hideDetails}
                        onChange={(checked) =>
                            updateCache(hideDetailsKey, checked)
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleMainStat')}
                        description={lang('toggleMainStatDesc')}
                        checked={preferences.showMain}
                        onChange={(showMain) =>
                            preferences.setPreferences({ showMain })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleMainPlusStat')}
                        description={lang('toggleMainPlusStatDesc')}
                        checked={preferences.showMainPlus}
                        onChange={(showMainPlus) =>
                            preferences.setPreferences({ showMainPlus })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleCompletionistStat')}
                        description={lang('toggleCompletionistStatDesc')}
                        checked={preferences.showComplete}
                        onChange={(showComplete) =>
                            preferences.setPreferences({ showComplete })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <ToggleField
                        label={lang('toggleAllPlayStylesStat')}
                        description={lang('toggleAllPlayStylesStatDesc')}
                        checked={preferences.showAllStyles}
                        onChange={(showAllStyles) =>
                            preferences.setPreferences({ showAllStyles })
                        }
                    />
                </PanelSectionRow>
            </PanelSection>

            <PanelSection title={lang('appearance')}>
                <PanelSectionRow>
                    <SliderField
                        label={lang('fontSize')}
                        description={`${appearance.fontSize}px`}
                        value={appearance.fontSize}
                        min={10}
                        max={40}
                        step={1}
                        showValue={false}
                        onChange={(fontSize: number) =>
                            setAppearance({ fontSize })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <SliderField
                        label={lang('labelFontSize')}
                        description={`${appearance.labelFontSize}px`}
                        value={appearance.labelFontSize}
                        min={6}
                        max={24}
                        step={1}
                        showValue={false}
                        onChange={(labelFontSize: number) =>
                            setAppearance({ labelFontSize })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <DropdownItem
                        label={lang('fontFamily')}
                        menuLabel={lang('fontFamily')}
                        rgOptions={fontOptions}
                        selectedOption={selectedFont}
                        onChange={(newVal: { data: number }) =>
                            setAppearance({
                                fontFamily:
                                    FONT_CHOICES[newVal.data]?.value ?? '',
                            })
                        }
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <HexField
                        label={lang('textColor')}
                        description={lang('inheritWhenEmpty')}
                        value={appearance.textColor}
                        onCommit={(textColor) => setAppearance({ textColor })}
                    />
                </PanelSectionRow>
                <PanelSectionRow>
                    <HexField
                        label={lang('labelColor')}
                        description={lang('inheritWhenEmpty')}
                        value={appearance.labelColor}
                        onCommit={(labelColor) => setAppearance({ labelColor })}
                    />
                </PanelSectionRow>
                {isFloating && (
                    <PanelSectionRow>
                        <HexField
                            label={lang('backgroundColor')}
                            value={appearance.backgroundColor}
                            onCommit={(backgroundColor) =>
                                setAppearance({
                                    // Empty is meaningless for the panel fill:
                                    // the opacity slider is how it is removed.
                                    backgroundColor:
                                        normalizeHex(backgroundColor) ??
                                        appearance.backgroundColor,
                                })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isFloating && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('backgroundOpacity')}
                            description={`${appearance.backgroundOpacity}%`}
                            value={appearance.backgroundOpacity}
                            min={0}
                            max={100}
                            step={5}
                            showValue={false}
                            onChange={(backgroundOpacity: number) =>
                                setAppearance({ backgroundOpacity })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isFloating && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('cornerRadius')}
                            description={`${appearance.cornerRadius}px`}
                            value={appearance.cornerRadius}
                            min={0}
                            max={24}
                            step={1}
                            showValue={false}
                            onChange={(cornerRadius: number) =>
                                setAppearance({ cornerRadius })
                            }
                        />
                    </PanelSectionRow>
                )}
                {isVertical && (
                    <PanelSectionRow>
                        <SliderField
                            label={lang('rowGap')}
                            description={`${appearance.rowGap}px`}
                            value={appearance.rowGap}
                            min={0}
                            max={20}
                            step={1}
                            showValue={false}
                            onChange={(rowGap: number) =>
                                setAppearance({ rowGap })
                            }
                        />
                    </PanelSectionRow>
                )}
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={resetAppearance}>
                        {lang('resetAppearance')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>

            <PanelSection>
                <PanelSectionRow>
                    <ButtonItem layout="below" onClick={handleClearCache}>
                        {lang('clearCache')}
                    </ButtonItem>
                </PanelSectionRow>
            </PanelSection>
        </>
    );
};
