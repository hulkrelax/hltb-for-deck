/*
  Checks the cache-lifecycle rules behind library sorting.

      npx rollup -c test/resolver.config.mjs
      node test/resolver.cjs

  These encode two decisions that are easy to get wrong and expensive when they
  are: a bulk-filled library must not re-fetch itself on the interactive
  twelve-hour clock, and a game HLTB genuinely does not list must stop being
  asked about.
*/

const assert = require('assert');
const r = require('./build/resolver.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

const NOW = new Date('2026-01-10T12:00:00Z');
const hoursAgo = (h) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

const row = (over = {}) => ({
    mainStat: '10.0',
    mainPlusStat: '--',
    completeStat: '--',
    allStylesStat: '--',
    lastUpdatedAt: hoursAgo(1),
    showStats: true,
    ...over,
});

// ------------------------------------------------------------------- TTL

check('a fresh interactive row is not stale', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: hoursAgo(1) }), NOW), false);
});
check('an interactive row older than 12h is stale', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: hoursAgo(13) }), NOW), true);
});

/*
  The regression this exists for. Backfilled rows previously shared the
  twelve-hour clock, so a 500-game library re-fetched itself twice a day --
  a thousand requests a day to a volunteer-run site for times that barely move.
*/
check('a backfilled row is NOT stale at 13 hours', () => {
    assert.strictEqual(
        r.isStale(row({ lastUpdatedAt: hoursAgo(13), fromBackfill: true }), NOW),
        false
    );
});
check('a backfilled row is still fresh at 29 days', () => {
    assert.strictEqual(
        r.isStale(
            row({ lastUpdatedAt: hoursAgo(24 * 29), fromBackfill: true }),
            NOW
        ),
        false
    );
});
check('a backfilled row does eventually expire', () => {
    assert.strictEqual(
        r.isStale(
            row({ lastUpdatedAt: hoursAgo(24 * 31), fromBackfill: true }),
            NOW
        ),
        true
    );
});
check('a string date does not throw', () => {
    assert.strictEqual(
        r.isStale(row({ lastUpdatedAt: hoursAgo(1).toISOString() }), NOW),
        false
    );
});
check('a missing date counts as stale rather than crashing', () => {
    assert.strictEqual(r.isStale(row({ lastUpdatedAt: undefined }), NOW), true);
});

// ----------------------------------------------------------------- retry

check('an uncached game is worth fetching', () => {
    assert.strictEqual(r.shouldRetry(null), true);
    assert.strictEqual(r.shouldRetry(undefined), true);
});
check('a game HLTB has never heard of is not retried', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'no-results' })), false);
});
check('a game the user marked as absent is not retried', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'manual-none' })), false);
});
check('a near-miss IS retried, since the matcher may improve', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'below-threshold' })), true);
});
check('a matched row is retried only on the staleness clock', () => {
    assert.strictEqual(r.shouldRetry(row({ outcome: 'matched' })), true);
});

// --------------------------------------------------------- override keys

check('a correction is keyed by appid and by normalized name', () => {
    assert.deepStrictEqual(r.overrideKeys(620, 'Portal 2'), [
        '620',
        'name:portal 2',
    ]);
});
check('the name key normalizes punctuation and case', () => {
    assert.deepStrictEqual(r.overrideKeys(1, "Mirror's Edge"), [
        '1',
        'name:mirrors edge',
    ]);
});
check('a nameless entry still has an appid key', () => {
    assert.deepStrictEqual(r.overrideKeys(7, '   '), ['7']);
});

// ---------------------------------------------------------------- report

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('resolver: all checks passed');
