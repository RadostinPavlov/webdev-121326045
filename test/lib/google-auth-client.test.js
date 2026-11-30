const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createGoogleAuthClient } = require('../../src/lib/google-auth-client');

const environment = {
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    PUBLIC_BASE_URL: 'https://club.example'
};

test('Google client creates an authorization URL with state and an S256 PKCE challenge', () => {
    const client = createGoogleAuthClient({ environment });
    const request = client.createAuthorizationRequest();
    const authorizationUrl = new URL(request.authorizationUrl);
    const parameters = authorizationUrl.searchParams;
    const expectedChallenge = crypto.createHash('sha256')
        .update(request.verifier)
        .digest('base64url');

    assert.equal(client.isConfigured(), true);
    assert.equal(authorizationUrl.origin + authorizationUrl.pathname,
        'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(parameters.get('client_id'), environment.GOOGLE_CLIENT_ID);
    assert.equal(parameters.get('redirect_uri'),
        'https://club.example/api/auth/google/callback');
    assert.equal(parameters.get('response_type'), 'code');
    assert.equal(parameters.get('scope'), 'openid email profile');
    assert.equal(parameters.get('code_challenge'), expectedChallenge);
    assert.equal(parameters.get('code_challenge_method'), 'S256');
    assert.ok(parameters.get('state'));
    assert.notEqual(request.state, request.verifier);
});

test('Google client reports disabled configuration when any required variable is missing', () => {
    for (const name of Object.keys(environment)) {
        const partial = { ...environment, [name]: '' };
        assert.equal(createGoogleAuthClient({ environment: partial }).isConfigured(), false);
    }
});

test('Google client exchanges a code with the PKCE verifier and retrieves userinfo', async () => {
    const calls = [];
    const client = createGoogleAuthClient({
        environment,
        async fetch(url, options) {
            calls.push({ url, options });
            if (url === 'https://oauth2.googleapis.com/token') {
                return {
                    ok: true,
                    async json() {
                        return { access_token: 'access-token' };
                    }
                };
            }
            return {
                ok: true,
                async json() {
                    return {
                        sub: 'google-subject',
                        email: 'member@example.com',
                        email_verified: true
                    };
                }
            };
        }
    });

    const token = await client.exchangeCode('auth-code', 'pkce-verifier');
    const identity = await client.getUserInfo(token);

    assert.equal(token, 'access-token');
    assert.equal(identity.email_verified, true);
    assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.deepEqual(Object.fromEntries(calls[0].options.body), {
        code: 'auth-code',
        client_id: environment.GOOGLE_CLIENT_ID,
        client_secret: environment.GOOGLE_CLIENT_SECRET,
        redirect_uri: 'https://club.example/api/auth/google/callback',
        grant_type: 'authorization_code',
        code_verifier: 'pkce-verifier'
    });
    assert.deepEqual(calls[1], {
        url: 'https://openidconnect.googleapis.com/v1/userinfo',
        options: { headers: { Authorization: 'Bearer access-token' } }
    });
});

test('Google client reports token and userinfo HTTP failures and malformed token responses', async () => {
    const tokenFailure = createGoogleAuthClient({
        environment,
        async fetch() {
            return { ok: false, status: 400 };
        }
    });
    await assert.rejects(tokenFailure.exchangeCode('code', 'verifier'), /status 400/);

    const malformedToken = createGoogleAuthClient({
        environment,
        async fetch() {
            return {
                ok: true,
                async json() {
                    return {};
                }
            };
        }
    });
    await assert.rejects(
        malformedToken.exchangeCode('code', 'verifier'),
        /did not include an access token/
    );

    const userinfoFailure = createGoogleAuthClient({
        environment,
        async fetch() {
            return { ok: false, status: 401 };
        }
    });
    await assert.rejects(userinfoFailure.getUserInfo('token'), /status 401/);
});
