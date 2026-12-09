// Credit to https://github.com/SteamGridDB/decky-steamgriddb/ for most of this
import {
    afterPatch,
    fakeRenderComponent,
    findInReactTree,
    findModuleChild,
    Patch,
} from 'decky-frontend-lib';

import { HLTBContextMenuItem } from '../components/HLTBContextMenuItem';

const addStatsSettingsMenuItem = (children: any[], appId: number) => {
    children.find((x: any) => x?.key === 'properties');
    // Find the index of the menu item for the game's properties
    const propertiesMenuItem = children.findIndex((item) =>
        findInReactTree(
            item,
            (x) =>
                x?.onSelected &&
                x.onSelected.toString().includes('AppProperties')
        )
    );
    // Add the HLTB Stats Setting Menu Item before the Properties Menu Item
    children.splice(
        propertiesMenuItem,
        0,
        <HLTBContextMenuItem appId={`${appId}`} />
    );
};

/**
 * Marker on the shared prototype, so a reload cannot stack a second patch.
 *
 * This patches SteamUI's own LibraryContextMenu class, which every copy of this
 * plugin shares. Two live patches both append a menu item on each render while
 * each one's dedupe pass only removes its own key, so the children array grows
 * without bound in a hot render path -- enough to take SteamUI down. Decky can
 * reload a plugin without calling onDismount, so refusing to patch twice has to
 * be enforced here rather than assumed.
 */
const PATCH_MARKER = '__hltbSortingContextMenuPatched';

const contextMenuPatch = (LibraryContextMenu: any) => {
    if (!LibraryContextMenu?.prototype) {
        console.warn(
            '[HLTB for Deck Sorting] LibraryContextMenu not found; skipping the context menu item.'
        );
        return undefined;
    }
    if (LibraryContextMenu.prototype[PATCH_MARKER]) {
        console.warn(
            '[HLTB for Deck Sorting] context menu already patched; skipping to avoid stacking patches.'
        );
        return undefined;
    }
    LibraryContextMenu.prototype[PATCH_MARKER] = true;

    // Variable for all patches applied to LibraryContextMenu
    const patches: {
        patchOne?: Patch;
        patchTwo?: Patch;
        unpatch: () => void;
    } = {
        unpatch: () => null,
    };

    patches.patchOne = afterPatch(
        LibraryContextMenu.prototype,
        'render',
        (_: Record<string, unknown>[], component: any) => {
            // Get the current app's ID
            const appid: number = component._owner.pendingProps.overview.appid;
            if (!patches.patchTwo) {
                patches.patchTwo = afterPatch(
                    component.type.prototype,
                    'shouldComponentUpdate',
                    ([nextProps]: any, shouldUpdate: boolean) => {
                        const hltbIndex = nextProps.children.findIndex(
                            (x: any) => x?.key === 'hltb-sorting-stats-settings'
                        );
                        hltbIndex != -1 &&
                            nextProps.children.splice(hltbIndex, 1);

                        if (shouldUpdate === true) {
                            let updatedAppid = appid;
                            // find the first menu component where there is a different app id than the current one
                            const parentOverview = nextProps.children.find(
                                (x: any) =>
                                    x?._owner?.pendingProps?.overview?.appid &&
                                    x._owner.pendingProps.overview.appid !==
                                        appid
                            );
                            // if found then use that appid
                            if (parentOverview) {
                                updatedAppid =
                                    parentOverview._owner.pendingProps.overview
                                        .appid;
                            }
                            addStatsSettingsMenuItem(
                                nextProps.children,
                                updatedAppid
                            );
                        }

                        return shouldUpdate;
                    }
                );
            } else {
                // Add the Menu Item if we've already patched
                addStatsSettingsMenuItem(component.props.children, appid);
            }

            return component;
        }
    );
    patches.unpatch = () => {
        patches.patchOne?.unpatch();
        patches.patchTwo?.unpatch();
        try {
            delete LibraryContextMenu.prototype[PATCH_MARKER];
        } catch {
            LibraryContextMenu.prototype[PATCH_MARKER] = false;
        }
    };
    return patches;
};

export const LibraryContextMenu = fakeRenderComponent(
    findModuleChild((m) => {
        if (typeof m !== 'object') return;
        for (const prop in m) {
            if (
                m[prop]?.toString() &&
                m[prop].toString().includes('().LibraryContextMenu')
            ) {
                return Object.values(m).find(
                    (sibling) =>
                        sibling?.toString().includes('createElement') &&
                        sibling?.toString().includes('navigator:')
                );
            }
        }
        return;
    })
).type;

export default contextMenuPatch;
