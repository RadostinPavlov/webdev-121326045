const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSafeResetTarget } = require('../../src/db/reset-guard');

// R1 (partner review): `npm run db:setup` empties every table and seeds accounts with the
// password published in README.md, so it must refuse any database that is not on this machine.
test('R1 db:setup refuses a remote database unless ALLOW_DB_RESET=yes', () => {
    const neon = 'postgresql://owner:secret@ep-example.eu-central-1.aws.neon.tech/clubevents';

    assert.throws(() => assertSafeResetTarget({ DATABASE_URL: neon }), /ALLOW_DB_RESET=yes/);
    assert.throws(
        () => assertSafeResetTarget({ DATABASE_URL: neon, ALLOW_DB_RESET: 'true' }),
        /ALLOW_DB_RESET=yes/
    );
    assert.doesNotThrow(() => assertSafeResetTarget({ DATABASE_URL: neon, ALLOW_DB_RESET: 'yes' }));
});

test('R1 db:setup still works against a local database', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
        assert.doesNotThrow(() => assertSafeResetTarget({
            DATABASE_URL: `postgresql://postgres:dev@${host}:5432/clubevents`
        }));
    }
    assert.throws(() => assertSafeResetTarget({}), /DATABASE_URL/);
});
