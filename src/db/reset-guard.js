const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

// db:setup empties every table and seeds demo accounts with a published password, so it only
// runs against a database on this machine unless ALLOW_DB_RESET=yes says otherwise.
function assertSafeResetTarget(environment = process.env) {
    if (!environment.DATABASE_URL) {
        throw new Error('DATABASE_URL is not set: see .env.example');
    }
    const host = new URL(environment.DATABASE_URL).hostname;
    if (!LOCAL_HOSTS.has(host) && environment.ALLOW_DB_RESET !== 'yes') {
        throw new Error(
            `Refusing to empty and seed the database on ${host}. ` +
            'Run with ALLOW_DB_RESET=yes only if you really mean to delete its data.'
        );
    }
}

module.exports = { assertSafeResetTarget };
