/*
  Checks correction parsing and the backfill's first-run guard.

      npx rollup -c test/corrections.config.mjs
      node test/corrections.cjs
*/

const assert = require('assert');
const c = require('./build/corrections.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

// ------------------------------------------------------------ hours input

check('a whole number of hours converts', () => {
    assert.strictEqual(c.hoursToSeconds('12'), 43200);
});
check('a decimal converts and rounds', () => {
    assert.strictEqual(c.hoursToSeconds('12.5'), 45000);
});
check('surrounding whitespace is tolerated', () => {
    assert.strictEqual(c.hoursToSeconds('  8 '), 28800);
});
check('blank means not given, not zero hours', () => {
    assert.strictEqual(c.hoursToSeconds(''), 0);
    assert.strictEqual(c.hoursToSeconds('   '), 0);
});
check('nonsense is rejected rather than becoming NaN', () => {
    assert.strictEqual(c.hoursToSeconds('soon'), 0);
    assert.strictEqual(c.hoursToSeconds(undefined), 0);
    assert.strictEqual(c.hoursToSeconds(null), 0);
});
check('a negative time is rejected', () => {
    assert.strictEqual(c.hoursToSeconds('-5'), 0);
});

// -------------------------------------------------------------- game ids

check('a bare id is accepted', () => {
    assert.strictEqual(c.parseGameId('12345'), 12345);
});
check('a full page address is accepted', () => {
    assert.strictEqual(
        c.parseGameId('https://howlongtobeat.com/game/68151'),
        68151
    );
});
check('an address with query or fragment still works', () => {
    assert.strictEqual(
        c.parseGameId('https://howlongtobeat.com/game/68151#comments'),
        68151
    );
});
check('a protocol-less address works', () => {
    assert.strictEqual(c.parseGameId('howlongtobeat.com/game/7'), 7);
});
check('an unrelated url is rejected', () => {
    assert.strictEqual(c.parseGameId('https://store.steampowered.com/app/620'), null);
});
check('a non-numeric string is rejected', () => {
    assert.strictEqual(c.parseGameId('portal 2'), null);
});
check('blank and nullish are rejected', () => {
    assert.strictEqual(c.parseGameId(''), null);
    assert.strictEqual(c.parseGameId(undefined), null);
});
check('zero is rejected, since it is not a real id', () => {
    assert.strictEqual(c.parseGameId('0'), null);
});

// --------------------------------------------------------- first-run guard

const app = (appId) => ({ appId });

/*
  The guard that keeps a fresh install from firing one request per game. A null
  snapshot means "never looked", which must yield nothing -- not "everything is
  new".
*/
check('a never-looked snapshot yields nothing', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2), app(3)], null),
        []
    );
});
check('an empty snapshot does treat everything as new', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2)], []).map((a) => a.appId),
        [1, 2]
    );
});
check('only genuinely new appids are returned', () => {
    assert.deepStrictEqual(
        c.selectNewApps([app(1), app(2), app(3)], [1, 3]).map((a) => a.appId),
        [2]
    );
});
check('a shrinking library yields nothing new', () => {
    assert.deepStrictEqual(c.selectNewApps([app(1)], [1, 2, 3]), []);
});
check('an unchanged library yields nothing new', () => {
    assert.deepStrictEqual(c.selectNewApps([app(1), app(2)], [1, 2]), []);
});

// ------------------------------------------------ settled library check

/*
  The bug this guards: collectionStore fills asynchronously after Steam starts,
  so an early read returns a fraction of the library. Snapshotting that
  fraction made every remaining game look newly added on the next tick, which
  fired a request per game at every startup -- enough sustained traffic to
  leave SteamUI unresponsive, and it repeated on each launch.
*/
check('a first reading is never settled, however large', () => {
    assert.strictEqual(c.isLibrarySettled(500, null), false);
});
check('a reading that disagrees with the last is not settled', () => {
    assert.strictEqual(c.isLibrarySettled(500, 10), false);
    assert.strictEqual(c.isLibrarySettled(10, 500), false);
});
check('two consecutive equal readings are settled', () => {
    assert.strictEqual(c.isLibrarySettled(500, 500), true);
});
check('an empty library is never settled, even twice over', () => {
    assert.strictEqual(c.isLibrarySettled(0, 0), false);
});

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('corrections: all checks passed');
