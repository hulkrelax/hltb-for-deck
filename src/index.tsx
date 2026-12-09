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

export default definePlugin((serverAPI: ServerAPI) => {
    const libraryContextMenuPatch = contextMenuPatch(LibraryContextMenu); //patchAppPage(serverAPI);
    const libraryAppPagePatch = patchAppPage(serverAPI);
    serverAPI.routerHook.addRoute(LOADING_ROUTE, LoadingScreen);
    serverAPI.routerHook.addRoute(LIBRARY_ROUTE, () => (
        <LibraryPage serverApi={serverAPI} />
    ));

    /*
      Started here rather than in a component: Decky only mounts a plugin's
      content while it is the active plugin with the Quick Access panel open, so
      a watcher inside the panel would stop watching the moment the user left
      it -- which is most of the time. definePlugin runs once at loader startup
      and its closure outlives the panel.
    */
    const stopLibraryWatcher = startLibraryWatcher(serverAPI);

    return {
        title: (
            <div className={staticClasses.Title}>HLTB for Deck (Sorting)</div>
        ),
        icon: <FaGamepad />,
        content: <QuickAccessView serverApi={serverAPI} />,
        onDismount() {
            stopLibraryWatcher();
            libraryContextMenuPatch?.unpatch();
            serverAPI.routerHook.removePatch(
                '/library/app/:appid',
                libraryAppPagePatch
            );
            serverAPI.routerHook.removeRoute(LOADING_ROUTE);
            serverAPI.routerHook.removeRoute(LIBRARY_ROUTE);
        },
    };
});
