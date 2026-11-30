const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
    createAuthService,
    createTokenService
} = require('../../src/services/auth.service');

test('login returns only a valid user and rejects missing users or incorrect passwords', async () => {
    const existing = {
        id: 10,
        email: 'member@example.com',
        role: 'member',
        password_hash: 'stored-hash'
    };
    const service = createAuthService({
        async findUserByEmail(email) {
            return email === existing.email ? existing : null;
        }
    }, {
        async verifyPassword(password, hash) {
            return password === 'correct' && hash === existing.password_hash;
        }
    });

    assert.deepEqual(await service.login('member@example.com', 'correct'), {
        id: 10,
        email: 'member@example.com',
        role: 'member'
    });
    assert.equal(await service.login('member@example.com', 'incorrect'), null);
    assert.equal(await service.login('missing@example.com', 'correct'), null);
});

test('login refuses Google-only accounts that have no password hash', async () => {
    const service = createAuthService({
        async findUserByEmail() {
            return { id: 1, email: 'google@example.com', password_hash: null };
        }
    }, {
        async verifyPassword() {
            assert.fail('A missing password hash must not be verified');
        }
    });

    assert.equal(await service.login('google@example.com', 'password'), null);
});

test('password verification handles unknown and Google-only users and verifies password accounts', async () => {
    let verifiedHash;
    const service = createAuthService({
        async findUserById(id) {
            if (id === 1) return null;
            return {
                id,
                password_hash: id === 2 ? null : 'stored-hash'
            };
        }
    }, {
        async verifyPassword(password, hash) {
            verifiedHash = hash;
            return password === 'correct';
        }
    });

    assert.equal(await service.verifyPassword(1, 'correct'), false);
    assert.equal(await service.verifyPassword(2, 'correct'), false);
    assert.equal(await service.verifyPassword(3, 'correct'), true);
    assert.equal(await service.verifyPassword(3, 'wrong'), false);
    assert.equal(verifiedHash, 'stored-hash');
});

test('Google account status returns password and provider-link state and rejects missing users', async () => {
    const service = createAuthService({
        async getGoogleAccountStatus(userId) {
            return userId === 1
                ? { hasPassword: true, googleLinked: false }
                : null;
        }
    });

    assert.deepEqual(await service.getGoogleAccountStatus(1), {
        hasPassword: true,
        googleLinked: false
    });
    await assert.rejects(service.getGoogleAccountStatus(2), /could not be found/);
});

test('Google sign-in requires a verified email before data access', async () => {
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            assert.fail('Unverified Google identities must not be looked up');
        }
    });

    for (const identity of [
        null,
        { sub: '', email: 'member@example.com', email_verified: true },
        { sub: 'subject', email: '', email_verified: true },
        { sub: 'subject', email: 'member@example.com', email_verified: false }
    ]) {
        await assert.rejects(service.authenticateGoogle(identity), {
            code: 'GOOGLE_EMAIL_NOT_VERIFIED'
        });
    }
});

test('Google sign-in uses an existing subject identity without matching its email', async () => {
    const existing = { id: 5, email: 'changed@example.com', role: 'member' };
    const service = createAuthService({
        async findUserByGoogleIdentity(provider, subject) {
            assert.deepEqual([provider, subject], ['google', 'google-subject']);
            return existing;
        },
        async findUserByEmail() {
            assert.fail('A linked subject must be resolved before email lookup');
        }
    });

    assert.deepEqual(await service.authenticateGoogle({
        sub: 'google-subject',
        email: 'new@example.com',
        email_verified: true
    }), existing);
});

test('Google sign-in rejects an existing password account without merging by email', async () => {
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail(email) {
            assert.equal(email, 'member@example.com');
            return { password_hash: 'stored-hash' };
        },
        async createGoogleUser() {
            assert.fail('An existing email must never be merged');
        }
    });

    await assert.rejects(
        service.authenticateGoogle({
            sub: 'google-subject',
            email: 'member@example.com',
            email_verified: true
        }),
        {
            code: 'EMAIL_HAS_PASSWORD_ACCOUNT',
            message: 'This email already has a password account. Sign in with your password and link Google from your account.'
        }
    );
});

test('Google sign-in rejects email collision with a passwordless account', async () => {
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail() {
            return { password_hash: null };
        }
    });

    await assert.rejects(
        service.authenticateGoogle({
            sub: 'another-subject',
            email: 'google@example.com',
            email_verified: true
        }),
        { code: 'EMAIL_ALREADY_REGISTERED' }
    );
});

test('Google sign-in creates a new account and identity', async () => {
    let creation;
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail() {
            return null;
        },
        async createGoogleUser(...args) {
            creation = args;
            return { id: 8, email: args[0], role: 'member' };
        }
    });

    assert.deepEqual(await service.authenticateGoogle({
        sub: 'new-subject',
        email: 'new@example.com',
        email_verified: true
    }), { id: 8, email: 'new@example.com', role: 'member' });
    assert.deepEqual(creation, ['new@example.com', 'google', 'new-subject']);
});

test('Google sign-in handles identity and email conflicts during account creation', async () => {
    let racedLookup = 0;
    const identityCreatedDuringRace = createAuthService({
        async findUserByGoogleIdentity() {
            racedLookup += 1;
            return racedLookup === 1
                ? null
                : { id: 11, email: 'new@example.com', role: 'member' };
        },
        async findUserByEmail() {
            return null;
        },
        async createGoogleUser() {
            return { error: 'IDENTITY_TAKEN' };
        }
    });
    assert.deepEqual(await identityCreatedDuringRace.authenticateGoogle({
        sub: 'subject',
        email: 'new@example.com',
        email_verified: true
    }), { id: 11, email: 'new@example.com', role: 'member' });

    const identityRace = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail() {
            return null;
        },
        async createGoogleUser() {
            return { error: 'IDENTITY_TAKEN' };
        }
    });
    await assert.rejects(
        identityRace.authenticateGoogle({
            sub: 'subject',
            email: 'new@example.com',
            email_verified: true
        }),
        { code: 'GOOGLE_IDENTITY_LINKED' }
    );

    const emailRace = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail() {
            return null;
        },
        async createGoogleUser() {
            return { error: 'EMAIL_TAKEN' };
        }
    });
    await assert.rejects(
        emailRace.authenticateGoogle({
            sub: 'subject',
            email: 'new@example.com',
            email_verified: true
        }),
        { code: 'EMAIL_HAS_PASSWORD_ACCOUNT' }
    );

    const identityFoundAfterRace = createAuthService({
        async findUserByGoogleIdentity() {
            return { id: 9, email: 'new@example.com', role: 'member' };
        }
    });
    assert.deepEqual(await identityFoundAfterRace.authenticateGoogle({
        sub: 'subject',
        email: 'new@example.com',
        email_verified: true
    }), { id: 9, email: 'new@example.com', role: 'member' });
});

test('Google sign-in rejects an invalid created account result', async () => {
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async findUserByEmail() {
            return null;
        },
        async createGoogleUser() {
            return null;
        }
    });

    await assert.rejects(service.authenticateGoogle({
        sub: 'subject',
        email: 'new@example.com',
        email_verified: true
    }), /could not be associated/);
});

test('Google linking rejects an identity linked to another user and allows the owner', async () => {
    let inserted = 0;
    const service = createAuthService({
        async findUserByGoogleIdentity(provider, subject) {
            assert.deepEqual([provider, subject], ['google', 'subject']);
            return { id: 2, email: 'owner@example.com' };
        },
        async linkGoogleIdentity() {
            inserted += 1;
            return { userId: 2 };
        }
    });
    const identity = {
        sub: 'subject',
        email: 'owner@example.com',
        email_verified: true
    };

    await assert.rejects(service.linkGoogle(1, identity), {
        code: 'GOOGLE_IDENTITY_LINKED'
    });
    assert.equal(await service.linkGoogle(2, identity), true);
    assert.equal(inserted, 1);
});

test('Google linking creates the identity and maps concurrent identity conflicts', async () => {
    let insertResult = { userId: 3 };
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            return null;
        },
        async linkGoogleIdentity(userId, provider, subject) {
            assert.deepEqual([userId, provider, subject], [3, 'google', 'subject']);
            return insertResult;
        }
    });
    const identity = {
        sub: 'subject',
        email: 'member@example.com',
        email_verified: true
    };

    assert.equal(await service.linkGoogle(3, identity), true);
    insertResult = { error: 'IDENTITY_TAKEN' };
    await assert.rejects(service.linkGoogle(3, identity), {
        code: 'GOOGLE_IDENTITY_LINKED'
    });
});

test('Google linking requires a verified email', async () => {
    const service = createAuthService({
        async findUserByGoogleIdentity() {
            assert.fail('Unverified identities must not be linked');
        }
    });

    await assert.rejects(service.linkGoogle(1, {
        sub: 'subject',
        email: 'member@example.com',
        email_verified: false
    }), { code: 'GOOGLE_EMAIL_NOT_VERIFIED' });
});

test('AC-7 signup creates a member with a password hash, never the plaintext password', async () => {
    const createdUsers = [];
    const password = 'correct horse battery staple';
    const service = createAuthService({
        async createUser(email, passwordHash) {
            const user = { id: 21, email, passwordHash, role: 'member' };
            createdUsers.push(user);
            return user;
        }
    }, {
        async hashPassword(value) {
            assert.equal(value, password);
            return 'salted-password-hash';
        }
    });

    const user = await service.signup('new-member@example.com', password);

    assert.deepEqual(user, {
        id: 21,
        email: 'new-member@example.com',
        role: 'member'
    });
    assert.deepEqual(createdUsers, [{
        id: 21,
        email: 'new-member@example.com',
        passwordHash: 'salted-password-hash',
        role: 'member'
    }]);
    assert.notEqual(createdUsers[0].passwordHash, password);
});

test('AC-7 signup maps the email-taken data result to a domain error', async () => {
    const service = createAuthService({
        async createUser() {
            return { error: 'EMAIL_TAKEN' };
        }
    }, {
        async hashPassword() {
            return 'salted-password-hash';
        }
    });

    await assert.rejects(
        service.signup('existing@example.com', 'password'),
        (error) => {
            assert.equal(error.code, 'EMAIL_TAKEN');
            assert.equal(error.message, 'Email is already registered');
            assert.equal(error.code.startsWith('23505'), false);
            return true;
        }
    );
});

test('AC-15 a valid MCP token is hashed before lookup and returns its user', async () => {
    const token = 'member-token-for-tests';
    const expectedHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
    let lookedUpHash;
    const user = { id: 1, email: 'member@example.com', role: 'member' };
    const service = createTokenService({
        async findUserByTokenHash(tokenHash) {
            lookedUpHash = tokenHash;
            return user;
        }
    });

    assert.deepEqual(await service.getUserForToken(token), user);
    assert.equal(lookedUpHash, expectedHash);
    assert.notEqual(lookedUpHash, token);
});

test('AC-15 a missing MCP token skips lookup and an unknown token returns no user', async () => {
    let lookups = 0;
    const service = createTokenService({
        async findUserByTokenHash() {
            lookups += 1;
            return null;
        }
    });

    assert.equal(await service.getUserForToken(undefined), null);
    assert.equal(await service.getUserForToken(''), null);
    assert.equal(await service.getUserForToken('unknown-token'), null);
    assert.equal(lookups, 1);
});
