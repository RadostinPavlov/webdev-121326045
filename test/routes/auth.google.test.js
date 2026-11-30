const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { once } = require('node:events');
const session = require('express-session');
const { createApp } = require('../../src/app');

const SESSION_SECRET = 'google-route-tests-only-secret';
const GOOGLE_IDENTITY = {
    sub: 'google-subject',
    email: 'member@example.com',
    email_verified: true
};

function createGoogleClient({ configured = true, identity = GOOGLE_IDENTITY } = {}) {
    const calls = [];
    let requestNumber = 0;
    return {
        calls,
        isConfigured() {
            return configured;
        },
        createAuthorizationRequest() {
            requestNumber += 1;
            return {
                state: `state-${requestNumber}`,
                verifier: `verifier-${requestNumber}`,
                authorizationUrl: `https://accounts.google.test/authorize?state=${requestNumber}`
            };
        },
        async exchangeCode(code, verifier) {
            calls.push(['exchangeCode', code, verifier]);
            return 'access-token';
        },
        async getUserInfo(token) {
            calls.push(['getUserInfo', token]);
            return identity;
        }
    };
}

function createHarness({ googleClient, authService } = {}) {
    const store = new session.MemoryStore();
    const app = createApp({
        googleAuthClient: googleClient,
        authService,
        sessionOptions: {
            store,
            secret: SESSION_SECRET,
            resave: false,
            saveUninitialized: false
        }
    });
    const server = app.listen(0);
    let baseUrlPromise;

    return {
        store,
        async start() {
            if (!baseUrlPromise) {
                baseUrlPromise = once(server, 'listening').then(
                    () => `http://127.0.0.1:${server.address().port}`
                );
            }
            return baseUrlPromise;
        },
        async close() {
            const closed = once(server, 'close');
            server.close();
            server.closeAllConnections();
            await closed;
        },
        async cookieFor(user) {
            const sid = `google-test-session-${user.id}`;
            const cookie = {
                originalMaxAge: null,
                expires: null,
                secure: false,
                httpOnly: true,
                path: '/',
                sameSite: false
            };
            await new Promise((resolve, reject) => {
                this.store.set(sid, { cookie, user }, (error) => {
                    if (error) reject(error);
                    else resolve();
                });
            });
            const signature = createHmac('sha256', SESSION_SECRET)
                .update(sid)
                .digest('base64')
                .replace(/=+$/, '');
            return `connect.sid=${encodeURIComponent(`s:${sid}.${signature}`)}`;
        },
        async request(path, options = {}) {
            const baseUrl = await this.start();
            return fetch(`${baseUrl}${path}`, {
                redirect: 'manual',
                ...options,
                headers: options.headers || {}
            });
        }
    };
}

async function withHarness(t, options, callback) {
    const harness = createHarness(options);
    t.after(() => harness.close());
    await harness.start();
    await callback(harness);
}

function cookieFrom(response) {
    return response.headers.get('set-cookie').split(';', 1)[0];
}

test('Google routes return 404 when Google configuration is missing', async (t) => {
    await withHarness(t, { googleClient: createGoogleClient({ configured: false }) }, async (harness) => {
        const status = await harness.request('/api/auth/google/status');
        const start = await harness.request('/api/auth/google');
        const link = await harness.request('/api/auth/google/link', { method: 'POST' });
        const callback = await harness.request('/api/auth/google/callback');

        assert.equal(status.status, 404);
        assert.equal(start.status, 404);
        assert.equal(link.status, 404);
        assert.equal(callback.status, 404);
    });
});

test('Google callback authenticates the verified user and regenerates the session', async (t) => {
    const googleClient = createGoogleClient();
    const authCalls = [];
    const authService = {
        async authenticateGoogle(identity) {
            authCalls.push(identity);
            return { id: 12, email: identity.email, role: 'member' };
        },
        async getGoogleAccountStatus() {
            return { hasPassword: false, googleLinked: true };
        }
    };

    await withHarness(t, { googleClient, authService }, async (harness) => {
        assert.equal((await harness.request('/api/auth/google/status')).status, 204);
        const start = await harness.request('/api/auth/google');
        assert.equal(start.status, 302);
        const oldCookie = cookieFrom(start);
        assert.equal(start.headers.get('location'),
            'https://accounts.google.test/authorize?state=1');

        const callback = await harness.request(
            '/api/auth/google/callback?code=auth-code&state=state-1',
            { headers: { Cookie: oldCookie } }
        );
        assert.equal(callback.status, 302);
        assert.equal(callback.headers.get('location'), '/events');
        assert.deepEqual(googleClient.calls, [
            ['exchangeCode', 'auth-code', 'verifier-1'],
            ['getUserInfo', 'access-token']
        ]);
        assert.deepEqual(authCalls, [GOOGLE_IDENTITY]);

        const newCookie = cookieFrom(callback);
        const me = await harness.request('/api/auth/me', {
            headers: { Cookie: newCookie }
        });
        assert.equal(me.status, 200);
        assert.deepEqual(await me.json(), {
            user: { id: 12, email: 'member@example.com', role: 'member' },
            googleAccount: { hasPassword: false, googleLinked: true }
        });
        const oldSession = await harness.request('/api/auth/me', {
            headers: { Cookie: oldCookie }
        });
        assert.equal(oldSession.status, 401);
    });
});

test('Google callback rejects an invalid state before contacting Google', async (t) => {
    const googleClient = createGoogleClient();
    await withHarness(t, { googleClient }, async (harness) => {
        const start = await harness.request('/api/auth/google');
        const response = await harness.request(
            '/api/auth/google/callback?code=auth-code&state=wrong-state',
            { headers: { Cookie: cookieFrom(start) } }
        );

        assert.equal(response.status, 302);
        assert.equal(response.headers.get('location'), '/login?googleError=invalid-state');
        assert.deepEqual(googleClient.calls, []);
    });
});

test('Google sign-in directs password-account conflicts to the exact linking guidance', async (t) => {
    const authService = {
        async authenticateGoogle() {
            const error = new Error(
                'This email already has a password account. Sign in with your password and link Google from your account.'
            );
            error.code = 'EMAIL_HAS_PASSWORD_ACCOUNT';
            throw error;
        }
    };

    await withHarness(t, { googleClient: createGoogleClient(), authService }, async (harness) => {
        const start = await harness.request('/api/auth/google');
        const response = await harness.request(
            '/api/auth/google/callback?code=auth-code&state=state-1',
            { headers: { Cookie: cookieFrom(start) } }
        );

        assert.equal(response.status, 302);
        assert.equal(response.headers.get('location'), '/login?googleError=password-account');
    });
});

test('Google linking requires a signed-in user and a correct re-entered password', async (t) => {
    const googleClient = createGoogleClient();
    let authorizationStarts = 0;
    const originalCreateRequest = googleClient.createAuthorizationRequest;
    googleClient.createAuthorizationRequest = function () {
        authorizationStarts += 1;
        return originalCreateRequest();
    };
    const authService = {
        async verifyPassword(userId, password) {
            return userId === 7 && password === 'correct-password';
        }
    };

    await withHarness(t, { googleClient, authService }, async (harness) => {
        const unauthenticated = await harness.request('/api/auth/google/link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'correct-password' })
        });
        assert.equal(unauthenticated.status, 401);

        const cookie = await harness.cookieFor({ id: 7, email: 'member@example.com' });
        const incorrect = await harness.request('/api/auth/google/link', {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'wrong-password' })
        });
        assert.equal(incorrect.status, 401);
        assert.deepEqual(await incorrect.json(), { error: 'Invalid password' });
        assert.equal(authorizationStarts, 0);

        const started = await harness.request('/api/auth/google/link', {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'correct-password' })
        });
        assert.equal(started.status, 200);
        assert.deepEqual(await started.json(), {
            authorizationUrl: 'https://accounts.google.test/authorize?state=1'
        });
        assert.equal(authorizationStarts, 1);
    });
});

test('Google callback links an identity to the signed-in user without regenerating the session', async (t) => {
    const googleClient = createGoogleClient();
    const linked = [];
    const authService = {
        async verifyPassword() {
            return true;
        },
        async getGoogleAccountStatus() {
            return { hasPassword: true, googleLinked: true };
        },
        async linkGoogle(userId, identity) {
            linked.push({ userId, identity });
        }
    };

    await withHarness(t, { googleClient, authService }, async (harness) => {
        const cookie = await harness.cookieFor({ id: 7, email: 'member@example.com' });
        const started = await harness.request('/api/auth/google/link', {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'correct-password' })
        });
        assert.equal(started.status, 200);

        const callback = await harness.request(
            '/api/auth/google/callback?code=auth-code&state=state-1',
            { headers: { Cookie: cookie } }
        );
        assert.equal(callback.status, 302);
        assert.equal(callback.headers.get('location'), '/events?google=linked');
        assert.deepEqual(linked, [{ userId: 7, identity: GOOGLE_IDENTITY }]);
        const me = await harness.request('/api/auth/me', { headers: { Cookie: cookie } });
        assert.equal(me.status, 200);
    });
});
