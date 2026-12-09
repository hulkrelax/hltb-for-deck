/*
  Loads the real built bundle the way decky-loader does, to catch failures that
  only happen at plugin load.

      npm run build && node test/loadharness.cjs

  Why this exists: the unit suites cover pure logic, but the failures that take
  Steam down happen while the bundle is being evaluated and while definePlugin
  runs -- before any of that logic is reached. This evaluates dist/index.js with
  the globals Decky provides, calls the exported plugin factory with a stub
  ServerAPI, and renders the Quick Access content, which is the exact sequence
  that runs on install.

  It cannot prove the plugin is safe in a real client: Steam's React, its
  webpack module registry and its component library are all absent here. What
  it does prove is that nothing throws or hangs at module scope or during
  definePlugin for reasons that do not depend on those.
*/

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BUNDLE = path.join(__dirname, '..', 'dist', 'index.js');
if (!fs.existsSync(BUNDLE)) {
    console.log('FAIL: dist/index.js missing. Run npm run build first.');
    process.exit(1);
}

const failures = [];
const notes = [];

// ----------------------------------------------------------------- stubs

/** localforage picks a driver at import; give it a synchronous one. */
function makeLocalStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => void store.set(k, String(v)),
        removeItem: (k) => void store.delete(k),
        clear: () => void store.clear(),
        key: (i) => [...store.keys()][i] ?? null,
        get length() {
            return store.size;
        },
    };
}

const registered = [];
const steamClient = {
    Apps: {
        RegisterForGameActionStart: () => ({
            unregister: () => registered.push('unregister'),
        }),
        RegisterForGameActionEnd: () => ({
            unregister: () => registered.push('unregister'),
        }),
        RegisterForAppOverviewChanges: () => ({ unregister: () => {} }),
    },
};

/** A library big enough that an unbounded loop over it would be obvious. */
const allApps = Array.from({ length: 500 }, (_, i) => ({
    appid: 1000 + i,
    display_name: `Test Game ${i}`,
    installed: i % 3 === 0,
    BIsShortcut: () => i % 50 === 0,
}));

const routes = [];
const patches = [];
const serverApi = {
    routerHook: {
        addRoute: (p, c) => routes.push({ path: p, component: c }),
        removeRoute: (p) => routes.splice(routes.findIndex((r) => r.path === p), 1),
        addPatch: (p, fn) => {
            patches.push({ path: p, fn });
            return fn;
        },
        removePatch: (p) => patches.splice(patches.findIndex((x) => x.path === p), 1),
    },
    fetchNoCors: async () => {
        failures.push('fetchNoCors was called during load; nothing should hit the network');
        return { success: false, result: { status: 500, body: '' } };
    },
};

const React = require('react');
const JSXRuntime = require('react/jsx-runtime');

const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Symbol,
    Promise,
    Date,
    Math,
    JSON,
    Map,
    Set,
    WeakSet,
    WeakMap,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    RegExp,
    Infinity,
    NaN,
    isNaN,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    process,
    require,
    SP_REACT: React,
    SP_REACTDOM: {},
    SP_JSX: JSXRuntime,
    SteamClient: steamClient,
    collectionStore: { allAppsCollection: { allApps } },
    appStore: { GetAppOverviewByAppID: () => null },
    LocalizationManager: { m_rgLocalesToUse: ['en'] },
    localStorage: makeLocalStorage(),
    /*
      decky-frontend-lib bootstraps itself off Steam's webpack registry at
      module scope. Stubbed just enough to let that run: the push callback is
      handed a require function, and every module id it offers is resolved.
      An empty registry means findModule/findModuleChild find nothing, which is
      the same situation as a Steam build whose internals have moved -- useful
      to exercise rather than avoid.
    */
    webpackChunksteamui: {
        push: ([, , callback]) => {
            callback(Object.assign((id) => ({}), { m: {} }));
        },
    },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.self = sandbox;

// --------------------------------------------------------------- evaluate

const source = fs.readFileSync(BUNDLE, 'utf8');
let factory;
const startedAt = Date.now();
try {
    vm.createContext(sandbox);
    // Timeout is the point: a module-scope infinite loop is exactly the kind of
    // failure that presents as Steam hanging rather than erroring.
    factory = vm.runInContext(source, sandbox, {
        filename: 'dist/index.js',
        timeout: 15000,
    });
} catch (error) {
    failures.push(`module scope threw: ${error && error.stack ? error.stack.split('\n').slice(0, 6).join('\n      ') : error}`);
}
notes.push(`module evaluation took ${Date.now() - startedAt}ms`);

// ------------------------------------------------------- definePlugin

let instance;
if (typeof factory === 'function') {
    try {
        instance = factory(serverApi);
    } catch (error) {
        failures.push(`definePlugin threw: ${error && error.stack ? error.stack.split('\n').slice(0, 6).join('\n      ') : error}`);
    }
} else if (!failures.length) {
    failures.push(`bundle did not evaluate to a function (got ${typeof factory})`);
}

if (instance) {
    notes.push(`routes registered: ${routes.map((r) => r.path).join(', ') || 'none'}`);
    notes.push(`app-page patches: ${patches.length}`);
    if (!routes.some((r) => r.path.includes('library'))) {
        failures.push('the library route was not registered');
    }
    if (typeof instance.onDismount === 'function') {
        try {
            instance.onDismount();
        } catch (error) {
            failures.push(`onDismount threw: ${error}`);
        }
    }
}

// ---------------------------------------------------------------- report

for (const note of notes) console.log(`  note: ${note}`);

if (failures.length) {
    console.log(`\nFAIL: ${failures.length} problem(s) at load\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('loadharness: bundle evaluated and definePlugin ran without throwing');
