const pool = require('./db');

async function findUserByEmail(email) {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    return result.rows[0] || null;
}

async function findUserById(id) {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return result.rows[0] || null;
}

async function getGoogleAccountStatus(userId) {
    const result = await pool.query(
        `SELECT
             users.password_hash IS NOT NULL AS "hasPassword",
             EXISTS (
                 SELECT 1
                 FROM user_identities
                 WHERE user_identities.user_id = users.id
                   AND user_identities.provider = 'google'
             ) AS "googleLinked"
         FROM users
         WHERE users.id = $1`,
        [userId]
    );
    return result.rows[0] || null;
}

async function findUserByGoogleIdentity(provider, providerUserId) {
    const result = await pool.query(
        `SELECT users.id, users.email, users.role, users.password_hash
         FROM users
         JOIN user_identities
           ON user_identities.user_id = users.id
         WHERE user_identities.provider = $1
           AND user_identities.provider_user_id = $2`,
        [provider, providerUserId]
    );
    return result.rows[0] || null;
}

async function createUser(email, passwordHash) {
    try {
        const result = await pool.query(
            `INSERT INTO users (email, password_hash, role)
             VALUES ($1, $2, 'member')
             RETURNING id, email, role`,
            [email, passwordHash]
        );
        return result.rows[0];
    } catch (error) {
        if (error.code === '23505') {
            return { error: 'EMAIL_TAKEN' };
        }
        throw error;
    }
}

async function createGoogleUser(email, provider, providerUserId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const userResult = await client.query(
            `INSERT INTO users (email, password_hash, role)
             VALUES ($1, NULL, 'member')
             RETURNING id, email, role`,
            [email]
        );
        const user = userResult.rows[0];
        await client.query(
            `INSERT INTO user_identities (provider, provider_user_id, user_id)
             VALUES ($1, $2, $3)`,
            [provider, providerUserId, user.id]
        );
        await client.query('COMMIT');
        return user;
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') {
            return {
                error: error.constraint === 'user_identities_provider_provider_user_id_key'
                    ? 'IDENTITY_TAKEN'
                    : 'EMAIL_TAKEN'
            };
        }
        throw error;
    } finally {
        client.release();
    }
}

async function linkGoogleIdentity(userId, provider, providerUserId) {
    try {
        await pool.query(
            `INSERT INTO user_identities (provider, provider_user_id, user_id)
             VALUES ($1, $2, $3)`,
            [provider, providerUserId, userId]
        );
        return { userId };
    } catch (error) {
        if (error.code === '23505') {
            return { error: 'IDENTITY_TAKEN' };
        }
        throw error;
    }
}

module.exports = {
    findUserByEmail,
    findUserById,
    getGoogleAccountStatus,
    findUserByGoogleIdentity,
    createUser,
    createGoogleUser,
    linkGoogleIdentity
};
