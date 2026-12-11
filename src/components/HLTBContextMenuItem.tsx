import { MenuItem, Navigation } from 'decky-frontend-lib';
import { setShowHide } from '../hooks/Cache';
import { LOADING_ROUTE } from '../routes';
import useLocalization from '../hooks/useLocalization';

type HLTBContextMenuItemProps = {
    appId: string;
};

export const HLTBContextMenuItem = ({ appId }: HLTBContextMenuItemProps) => {
    const lang = useLocalization();
    return (
        <MenuItem
            key="hltb-sorting-stats-settings"
            onSelected={() => {
                // little hacky but it works
                setShowHide(appId);
                Navigation.Navigate(LOADING_ROUTE);
                setTimeout(() => Navigation.NavigateBack(), 1000);
            }}
        >
            {lang('showHideStats')}
        </MenuItem>
    );
};
