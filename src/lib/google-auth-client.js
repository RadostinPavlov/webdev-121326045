const crypto = require('node:crypto');

const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

function createGoogleAuthClient({
    environment = process.env,
    fetch: fetchImplementation = globalThis.fetch
} = {}) {
    function configuration() {
        return {
            clientId: environment.GOOGLE_CLIENT_ID,
            clientSecret: environment.GOOGLE_CLIENT_SECRET,
            baseUrl: environment.PUBLIC_BASE_URL
        };
    }

    function isConfigured() {
        const { clientId, clientSecret, baseUrl } = configuration();
        return Boolean(clientId && clientSecret && baseUrl);
    }

    function redirectUri() {
        return `${configuration().baseUrl}/api/auth/google/callback`;
    }

    function createAuthorizationRequest() {
        const { clientId } = configuration();
        const state = crypto.randomBytes(32).toString('base64url');
        const verifier = crypto.randomBytes(32).toString('base64url');
        const challenge = crypto.createHash('sha256')
            .update(verifier)
            .digest('base64url');
        const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
        authorizationUrl.search = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri(),
            response_type: 'code',
            scope: 'openid email profile',
            state,
            code_challenge: challenge,
            code_challenge_method: 'S256'
        }).toString();

        return { state, verifier, authorizationUrl: authorizationUrl.toString() };
    }

    async function exchangeCode(code, verifier) {
        const { clientId, clientSecret } = configuration();
        const response = await fetchImplementation(GOOGLE_TOKEN_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri(),
                grant_type: 'authorization_code',
                code_verifier: verifier
            })
        });
        if (!response.ok) {
            throw new Error(`Google token exchange failed with status ${response.status}`);
        }
        const result = await response.json();
        if (typeof result.access_token !== 'string' || !result.access_token) {
            throw new Error('Google token response did not include an access token');
        }
        return result.access_token;
    }

    async function getUserInfo(accessToken) {
        const response = await fetchImplementation(GOOGLE_USERINFO_ENDPOINT, {
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!response.ok) {
            throw new Error(`Google userinfo request failed with status ${response.status}`);
        }
        return response.json();
    }

    return {
        isConfigured,
        createAuthorizationRequest,
        exchangeCode,
        getUserInfo
    };
}

module.exports = { createGoogleAuthClient };
