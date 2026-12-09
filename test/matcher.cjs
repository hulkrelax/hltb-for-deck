/*
  Checks the HLTB title matcher against awkward real-world names.

  Build first:
      npx rollup -c test/matcher.config.mjs
      node test/matcher.cjs

  The cases below are the failure modes the matcher exists to fix: edition
  suffixes that sank the old query, launcher tags on non-Steam shortcuts, and
  sequels that pure edit distance happily confused with each other.
*/

const assert = require('assert');
const m = require('./build/matcher.cjs');

const failures = [];
function check(label, fn) {
    try {
        fn();
    } catch (error) {
        failures.push(`${label}: ${error.message}`);
    }
}

// ------------------------------------------------------------ normalizing

check('normalize lowercases and strips punctuation', () => {
    assert.strictEqual(m.normalizeTitle("Mirror's Edge"), 'mirrors edge');
});
check('normalize removes diacritics', () => {
    assert.strictEqual(m.normalizeTitle('Pokémon Snap'), 'pokemon snap');
});
check('normalize collapses runs of whitespace', () => {
    assert.strictEqual(m.normalizeTitle('  Half   Life  '), 'half life');
});
check('normalize tolerates nullish input', () => {
    assert.strictEqual(m.normalizeTitle(undefined), '');
    assert.strictEqual(m.normalizeTitle(null), '');
});

// --------------------------------------------------------------- cleaning

check('clean strips a Game of the Year suffix', () => {
    assert.strictEqual(
        m.cleanTitle('Fallout: New Vegas Game of the Year Edition'),
        'fallout new vegas'
    );
});
check('clean strips a named edition', () => {
    assert.strictEqual(
        m.cleanTitle('Divinity: Original Sin 2 - Definitive Edition'),
        'divinity original sin 2'
    );
});
check('clean strips Remastered', () => {
    assert.strictEqual(
        m.cleanTitle('Dark Souls Remastered'),
        'dark souls'
    );
});
check('clean strips a launcher tag in brackets', () => {
    assert.strictEqual(m.cleanTitle('Cyberpunk 2077 (Epic)'), 'cyberpunk 2077');
});
check('clean strips trademark glyphs', () => {
    assert.strictEqual(m.cleanTitle('NieR:Automata™'), 'nierautomata');
});
check('clean keeps HD, which is often part of the real title', () => {
    assert.ok(m.cleanTitle('Kingdom Hearts HD 1.5 Remix').includes('hd'));
});
check('clean keeps a bare number that is part of the title', () => {
    assert.strictEqual(m.cleanTitle('Portal 2'), 'portal 2');
});

// --------------------------------------------------------------- subtitle

check('subtitle split drops the part after a colon', () => {
    assert.strictEqual(
        m.withoutSubtitle('The Witcher 3: Wild Hunt'),
        'the witcher 3'
    );
});
check('subtitle split handles a spaced dash', () => {
    assert.strictEqual(
        m.withoutSubtitle('Deus Ex - Human Revolution'),
        'deus ex'
    );
});
check('subtitle split refuses a one-word head as too generic', () => {
    assert.strictEqual(m.withoutSubtitle('Portal: Still Alive'), '');
});
check('subtitle split returns empty when there is no separator', () => {
    assert.strictEqual(m.withoutSubtitle('Hollow Knight'), '');
});

// ---------------------------------------------------------- query variants

check('variants lead with the cleaned title', () => {
    const v = m.queryVariants('Fallout: New Vegas Game of the Year Edition');
    assert.strictEqual(v[0], 'fallout new vegas');
});
check('variants include a subtitle-free form', () => {
    const v = m.queryVariants('The Witcher 3: Wild Hunt');
    assert.ok(v.includes('the witcher 3'), JSON.stringify(v));
});
check('variants shorten a very long title', () => {
    const v = m.queryVariants(
        'Call of Duty Modern Warfare 2 Campaign Remastered Extra Words'
    );
    assert.ok(
        v.some((x) => x.split(' ').length === 4),
        JSON.stringify(v)
    );
});
check('variants are unique and non-empty', () => {
    const v = m.queryVariants('Hollow Knight');
    assert.deepStrictEqual(v, [...new Set(v)]);
    assert.ok(v.every((x) => x.length > 0));
});
check('variants always offer at least one query', () => {
    assert.ok(m.queryVariants('Portal 2').length >= 1);
});
check('variants of an empty title are empty, not [""]', () => {
    assert.deepStrictEqual(m.queryVariants('   '), []);
});

// --------------------------------------------------------- sequel numbers

check('sequel number reads arabic numerals', () => {
    assert.strictEqual(m.sequelNumber('Portal 2'), 2);
});
check('sequel number reads roman numerals', () => {
    assert.strictEqual(m.sequelNumber('Final Fantasy VII'), 7);
});
check('sequel number is null when absent', () => {
    assert.strictEqual(m.sequelNumber('Portal'), null);
});
check('sequel number ignores a number that is not trailing', () => {
    assert.strictEqual(m.sequelNumber('Half Life 2 Episode One'), null);
});

// ------------------------------------------------------------ similarity

check('identical titles score 1', () => {
    assert.strictEqual(m.similarity('portal 2', 'Portal 2'), 1);
});
check('a typo still scores highly', () => {
    assert.ok(m.similarity('mirrors edge', "Mirror's Edge") > 0.9);
});
check('a different sequel is penalised below the floor', () => {
    const score = m.similarity('portal', 'Portal 2');
    assert.ok(
        score < m.DEFAULT_CONFIDENCE_FLOOR,
        `expected < floor, got ${score}`
    );
});
check('mismatched roman sequels are penalised', () => {
    const score = m.similarity('final fantasy vii', 'Final Fantasy VIII');
    assert.ok(score < m.DEFAULT_CONFIDENCE_FLOOR, `got ${score}`);
});
check('matching sequels are not penalised', () => {
    assert.ok(m.similarity('the witcher 3', 'The Witcher 3') === 1);
});
check('unrelated titles score low', () => {
    assert.ok(m.similarity('portal 2', 'Euro Truck Simulator') < 0.4);
});
check('empty input scores 0 rather than throwing', () => {
    assert.strictEqual(m.similarity('', 'Portal'), 0);
});

// ----------------------------------------------------------- pickBestMatch

const candidate = (id, name, steam = 0, count = 100) => ({
    game_id: id,
    game_name: name,
    profile_steam: steam,
    comp_all_count: count,
});

check('no candidates yields null', () => {
    assert.strictEqual(m.pickBestMatch('Portal', 400, []), null);
});

check("HLTB's own steam appid wins outright", () => {
    const rows = [
        candidate(1, 'Completely Different Game', 400),
        candidate(2, 'Portal'),
    ];
    const result = m.pickBestMatch('Portal', 400, rows);
    assert.strictEqual(result.candidate.game_id, 1);
    assert.strictEqual(result.source, 'steam-id');
    assert.strictEqual(result.confidence, 1);
});

check('an exact name match beats a fuzzy one', () => {
    const rows = [candidate(1, 'Portal 2'), candidate(2, 'Portal')];
    const result = m.pickBestMatch('Portal', 0, rows);
    assert.strictEqual(result.candidate.game_id, 2);
    assert.strictEqual(result.source, 'name-exact');
});

check('an edition suffix still matches the base game', () => {
    const rows = [candidate(1, 'Fallout: New Vegas')];
    const result = m.pickBestMatch(
        'Fallout: New Vegas Game of the Year Edition',
        0,
        rows
    );
    assert.ok(result, 'expected a match');
    assert.strictEqual(result.candidate.game_id, 1);
});

/*
  The regression that matters most. Upstream took possibleChoices[0]
  unconditionally, so a library entry whose game is absent from the results
  still got a time -- from whichever unrelated row happened to sort first.
*/
check('a wrong-only result set yields null instead of a wrong time', () => {
    const rows = [
        candidate(1, 'Euro Truck Simulator 2'),
        candidate(2, 'Farming Simulator 19'),
    ];
    assert.strictEqual(m.pickBestMatch('Hollow Knight', 0, rows), null);
});

check('a sequel is not accepted in place of the original', () => {
    const rows = [candidate(1, 'Portal 2')];
    assert.strictEqual(m.pickBestMatch('Portal', 0, rows), null);
});

check('ties break towards the more-completed entry', () => {
    const rows = [
        candidate(1, 'Doom Eternaal', 0, 10),
        candidate(2, 'Doom Eternaal', 0, 9000),
    ];
    const result = m.pickBestMatch('Doom Eternal', 0, rows);
    assert.strictEqual(result.candidate.game_id, 2);
});

check('the confidence floor is configurable', () => {
    const rows = [candidate(1, 'Portal 2')];
    const lenient = m.pickBestMatch('Portal', 0, rows, 0.1);
    assert.ok(lenient, 'a low floor should accept the sequel');
    assert.strictEqual(lenient.source, 'name-fuzzy');
});

// Apostrophes vanish in normalization, so "Mirrors Edge" is an *exact* match
// rather than a fuzzy one -- a genuinely misspelt title is needed here.
check('an accepted fuzzy match reports its confidence', () => {
    const rows = [candidate(1, 'Doom Eternaal')];
    const result = m.pickBestMatch('Doom Eternal', 0, rows);
    assert.ok(result, 'expected a match');
    assert.ok(
        result.confidence > 0.9 && result.confidence < 1,
        `got ${result.confidence}`
    );
    assert.strictEqual(result.source, 'name-fuzzy');
});

check('punctuation-only differences count as exact', () => {
    const rows = [candidate(1, "Mirror's Edge")];
    const result = m.pickBestMatch('Mirrors Edge', 0, rows);
    assert.strictEqual(result.source, 'name-exact');
    assert.strictEqual(result.confidence, 1);
});

// ---------------------------------------------------------------- report

if (failures.length) {
    console.log(`FAIL: ${failures.length} check(s) failed\n`);
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
}
console.log('matcher: all checks passed');
