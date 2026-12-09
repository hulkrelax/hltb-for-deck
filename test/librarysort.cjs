/*
  Checks library ordering and filtering.

      npx rollup -c test/librarysort.config.mjs
      node test/librarysort.cjs

  The cases that matter are about absent data. A game the matcher could not
  resolve has no time, and the tempting shortcut -- treat it as zero -- makes
  "shortest first" open with every failure and sweeps unmatched games into
  "under 5 hours". Both are tested against here.
*/

const assert = require('assert');
const s = require('./build/librarysort.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

const hours = (h) => h * 3600;

const app = (appId, title, over = {}) => ({
    appId,
    title,
    isShortcut: false,
    installed: true,
    ...over,
});

const stats = (over = {}) => ({
    mainStat: '--',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    lastUpdatedAt: new Date(),
    showStats: true,
    ...over,
});

const row = (appId, title, mainHours, over = {}) => ({
    app: app(appId, title, over.app),
    stats:
        mainHours === null
            ? over.noStats
                ? null
                : stats()
            : stats({ mainSeconds: hours(mainHours), ...over.stats }),
});

const filters = (over = {}) => ({ ...s.DEFAULT_FILTERS, ...over });

// ----------------------------------------------------------------- basics

check('secondsFor reads the chosen key', () => {
    const r = row(1, 'A', 10);
    assert.strictEqual(s.secondsFor(r, 'main'), hours(10));
    assert.strictEqual(s.secondsFor(r, 'complete'), 0);
});
check('secondsFor treats a null stats row as unknown', () => {
    assert.strictEqual(s.secondsFor(row(1, 'A', null, { noStats: true }), 'main'), 0);
});
check('hasAnyTime looks across every key', () => {
    assert.strictEqual(s.hasAnyTime(row(1, 'A', null)), false);
    assert.strictEqual(
        s.hasAnyTime(row(1, 'A', null, { stats: {} }) && row(1, 'A', 5)),
        true
    );
    assert.strictEqual(
        s.hasAnyTime({
            app: app(1, 'A'),
            stats: stats({ completeSeconds: hours(3) }),
        }),
        true
    );
});

// ------------------------------------------------------------------ sort

const mixed = [
    row(1, 'Bravo', 30),
    row(2, 'Alpha', 5),
    row(3, 'Charlie', null), // unmatched
    row(4, 'Delta', 12),
];

check('ascending puts the shortest first', () => {
    const out = s.sortRows(mixed, filters({ direction: 'asc' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Delta', 'Bravo', 'Charlie']
    );
});

/*
  The important one. If unknown sorted as 0, "shortest first" would lead with
  Charlie -- a game whose length nobody knows.
*/
check('ascending does NOT lead with an unmatched game', () => {
    const out = s.sortRows(mixed, filters({ direction: 'asc' }));
    assert.notStrictEqual(out[0].app.title, 'Charlie');
    assert.strictEqual(out[out.length - 1].app.title, 'Charlie');
});

check('descending puts the longest first and still trails unmatched', () => {
    const out = s.sortRows(mixed, filters({ direction: 'desc' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Bravo', 'Delta', 'Alpha', 'Charlie']
    );
});

check('equal times break ties by title, not render order', () => {
    const tied = [row(1, 'Zulu', 10), row(2, 'Alpha', 10), row(3, 'Mike', 10)];
    const out = s.sortRows(tied, filters());
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Mike', 'Zulu']
    );
});

check('sorting by name ignores times entirely', () => {
    const out = s.sortRows(mixed, filters({ sortKey: 'name' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Bravo', 'Charlie', 'Delta']
    );
});

check('sorting by name descending reverses', () => {
    const out = s.sortRows(
        mixed,
        filters({ sortKey: 'name', direction: 'desc' })
    );
    assert.strictEqual(out[0].app.title, 'Delta');
});

check('sort does not mutate its input', () => {
    const before = mixed.map((r) => r.app.title);
    s.sortRows(mixed, filters({ direction: 'desc' }));
    assert.deepStrictEqual(
        mixed.map((r) => r.app.title),
        before
    );
});

check('sorting an empty list is fine', () => {
    assert.deepStrictEqual(s.sortRows([], filters()), []);
});

// ---------------------------------------------------------------- filter

check('a search matches a case-insensitive substring', () => {
    const out = s.applyFilters(mixed, filters({ search: 'alp' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha']
    );
});

check('with-data drops unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ data: 'with-data' }));
    assert.ok(!out.some((r) => r.app.title === 'Charlie'));
    assert.strictEqual(out.length, 3);
});

check('without-data keeps only unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ data: 'without-data' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Charlie']
    );
});

check('a time range selects on the sort key', () => {
    const out = s.applyFilters(
        mixed,
        filters({ minHours: 10, maxHours: 20, sortKey: 'main' })
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Delta']
    );
});

/*
  An unknown time is not "0 hours". Without this, every game the matcher failed
  on would be reported as being under five hours long.
*/
check('a bounded range excludes unmatched games', () => {
    const out = s.applyFilters(mixed, filters({ minHours: 0, maxHours: 5 }));
    assert.ok(
        !out.some((r) => r.app.title === 'Charlie'),
        'unmatched game leaked into a 0-5 hour range'
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha']
    );
});

check('an unbounded range keeps unmatched games', () => {
    const out = s.applyFilters(mixed, filters());
    assert.strictEqual(out.length, 4);
});

check('installed-only filters on the app flag', () => {
    const rows = [
        row(1, 'Yes', 5),
        row(2, 'No', 5, { app: { installed: false } }),
    ];
    const out = s.applyFilters(rows, filters({ install: 'installed' }));
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Yes']
    );
});

check('source filters split steam and shortcut entries', () => {
    const rows = [
        row(1, 'Steam', 5),
        row(2, 'Shortcut', 5, { app: { isShortcut: true } }),
    ];
    assert.deepStrictEqual(
        s.applyFilters(rows, filters({ source: 'steam' })).map((r) => r.app.title),
        ['Steam']
    );
    assert.deepStrictEqual(
        s
            .applyFilters(rows, filters({ source: 'shortcut' }))
            .map((r) => r.app.title),
        ['Shortcut']
    );
});

// ----------------------------------------------------------------- joined

check('buildRows attaches stats by appid and tolerates gaps', () => {
    const rows = s.buildRows([app(1, 'A'), app(2, 'B')], {
        '1': stats({ mainSeconds: hours(4) }),
    });
    assert.strictEqual(rows[0].stats.mainSeconds, hours(4));
    assert.strictEqual(rows[1].stats, null);
});

check('prepareRows filters before sorting', () => {
    const out = s.prepareRows(
        [app(1, 'Bravo'), app(2, 'Alpha'), app(3, 'Charlie')],
        {
            '1': stats({ mainSeconds: hours(30) }),
            '2': stats({ mainSeconds: hours(5) }),
        },
        filters({ data: 'with-data', direction: 'asc' })
    );
    assert.deepStrictEqual(
        out.map((r) => r.app.title),
        ['Alpha', 'Bravo']
    );
});

// ---------------------------------------------------------------- report

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('librarysort: all checks passed');
