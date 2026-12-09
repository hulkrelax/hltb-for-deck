import { definePlugin, ServerAPI, staticClasses } from 'decky-frontend-lib';
import { FaGamepad } from 'react-icons/fa';
import { patchAppPage } from './patches/LibraryApp';
import { QuickAccessView } from './components/QuickAccessView/QuickAccessView';
import contextMenuPatch, {
    LibraryContextMenu,
} from './patches/LibraryContextMenu';
import { LoadingScreen } from './components/LoadingScreen';
import { LibraryPage } from './components/LibraryPage/LibraryPage';
import { startLibraryWatcher } from './services/backfill';
import { LIBRARY_ROUTE, LOADING_ROUTE } from './routes';

/**
 * Run a load-time step without letting it take the whole plugin down.
 *
 * These patches reach into SteamUI internals that change between client
 * builds. Left unguarded, one of them throwing aborts definePlugin and Decky
 * reports the plugin as broken instead of loading the parts that still work --
 * so a single stale selector costs every feature.
 */
function attempt<T>(label: string, fn: () => T): T | undefined {
    try {
        return fn();
    } catch (error) {
        console.error(`[HLTB for Deck Sorting] ${label} failed:`, error);
        return undefined;
    }
}

export default definePlugin((serverAPI: ServerAPI) => {
    const libraryContextMenuPatch = attempt('context menu patch', () =>
        contextMenuPatch(LibraryContextMenu)
    );
    const libraryAppPagePatch = attempt('app page patch', () =>
        patchAppPage(serverAPI)
    );

    attempt('route registration', () => {
        serverAPI.routerHook.addRoute(LOADING_ROUTE, LoadingScreen);
        serverAPI.routerHook.addRoute(LIBRARY_ROUTE, () => (
            <LibraryPage serverApi={serverAPI} />
        ));
    });

    /*
      Started here rather than in a component: Decky only mounts a plugin's
      content while it is the active plugin with the Quick Access panel open, so
      a watcher inside the panel would stop watching the moment the user left
      it -- which is most of the time. definePlugin runs once at loader startup
      and its closure outlives the panel.
    */
    const stopLibraryWatcher =
        attempt('library watcher', () => startLibraryWatcher(serverAPI)) ??
        (() => undefined);

    return {
        title: <div className={staticClasses.Title}>HLTB for Deck Sorting</div>,
        icon: <FaGamepad />,
        content: <QuickAccessView serverApi={serverAPI} />,
        onDismount() {
            attempt('watcher teardown', stopLibraryWatcher);
            attempt('context menu unpatch', () =>
                libraryContextMenuPatch?.unpatch()
            );
            attempt('route teardown', () => {
                if (libraryAppPagePatch) {
                    serverAPI.routerHook.removePatch(
                        '/library/app/:appid',
                        libraryAppPagePatch
                    );
                }
                serverAPI.routerHook.removeRoute(LOADING_ROUTE);
                serverAPI.routerHook.removeRoute(LIBRARY_ROUTE);
            });
        },
    };
});
