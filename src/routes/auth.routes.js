const express = require('express');
const authService = require('../services/auth.service');
const { createGoogleAuthClient } = require('../lib/google-auth-client');

const googleAuthClient = createGoogleAuthClient();

function createAuthRouter(
    injectedAuthService = authService,
    injectedGoogleAuthClient = googleAuthClient
) {
    const router = express.Router();

    function googleUnavailable(res) {
        return res.status(404).json({ error: 'Not found' });
    }

    function beginGoogleFlow(req, action, res) {
        const request = injectedGoogleAuthClient.createAuthorizationRequest();
        req.session.googleOAuthState = request.state;
        req.session.googlePkceVerifier = request.verifier;
        req.session.googleOAuthAction = action;
        return res.redirect(request.authorizationUrl);
    }

    router.post('/login', async (req, res, next) => {
        const { email, password } = req.body;

        // Only strings go on to the service: anything else used to reach scrypt, answer 500
        // and put the value in the log (R10).
        if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        try {
            const user = await injectedAuthService.login(email, password);
            if (user) {
                return req.session.regenerate((err) => {
                    if (err) {
                        return next(err);
                    }
                    req.session.user = user;
                    return res.json({ message: 'Logged in successfully', user });
                });
            }
            return res.status(401).json({ error: 'Invalid email or password' });
        } catch (error) {
            return next(error);
        }
    });

    router.get('/google/status', (req, res) => {
        if (!injectedGoogleAuthClient.isConfigured()) {
            return googleUnavailable(res);
        }
        return res.sendStatus(204);
    });

    router.get('/google', (req, res) => {
        if (!injectedGoogleAuthClient.isConfigured()) {
            return googleUnavailable(res);
        }
        return beginGoogleFlow(req, 'login', res);
    });

    router.post('/google/link', async (req, res, next) => {
        if (!injectedGoogleAuthClient.isConfigured()) {
            return googleUnavailable(res);
        }
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }
        if (typeof req.body.password !== 'string' || !req.body.password) {
            return res.status(400).json({ error: 'Password is required' });
        }

        try {
            const validPassword = await injectedAuthService.verifyPassword(
                req.session.user.id,
                req.body.password
            );
            if (!validPassword) {
                return res.status(401).json({ error: 'Invalid password' });
            }

            const request = injectedGoogleAuthClient.createAuthorizationRequest();
            req.session.googleOAuthState = request.state;
            req.session.googlePkceVerifier = request.verifier;
            req.session.googleOAuthAction = 'link';
            return res.json({ authorizationUrl: request.authorizationUrl });
        } catch (error) {
            return next(error);
        }
    });

    router.get('/google/callback', async (req, res, next) => {
        if (!injectedGoogleAuthClient.isConfigured()) {
            return googleUnavailable(res);
        }

        const expectedState = req.session.googleOAuthState;
        const verifier = req.session.googlePkceVerifier;
        const action = req.session.googleOAuthAction;
        delete req.session.googleOAuthState;
        delete req.session.googlePkceVerifier;
        delete req.session.googleOAuthAction;

        if (
            typeof expectedState !== 'string' ||
            typeof verifier !== 'string' ||
            typeof req.query.state !== 'string' ||
            req.query.state !== expectedState ||
            typeof req.query.code !== 'string' ||
            !req.query.code
        ) {
            return res.redirect(action === 'link'
                ? '/events?google=invalid-state'
                : '/login?googleError=invalid-state');
        }

        try {
            const accessToken = await injectedGoogleAuthClient.exchangeCode(
                req.query.code,
                verifier
            );
            const identity = await injectedGoogleAuthClient.getUserInfo(accessToken);

            if (action === 'link') {
                if (!req.session.user) {
                    return res.redirect('/login?googleError=link-session-expired');
                }
                await injectedAuthService.linkGoogle(req.session.user.id, identity);
                return res.redirect('/events?google=linked');
            }

            const user = await injectedAuthService.authenticateGoogle(identity);
            return req.session.regenerate((error) => {
                if (error) {
                    return next(error);
                }
                req.session.user = user;
                return res.redirect('/events');
            });
        } catch (error) {
            if (error.code === 'EMAIL_HAS_PASSWORD_ACCOUNT') {
                return res.redirect('/login?googleError=password-account');
            }
            if (error.code === 'GOOGLE_IDENTITY_LINKED') {
                return res.redirect(action === 'link'
                    ? '/events?google=identity-linked'
                    : '/login?googleError=identity-linked');
            }
            if (error.code === 'GOOGLE_EMAIL_NOT_VERIFIED') {
                return res.redirect(action === 'link'
                    ? '/events?google=email-unverified'
                    : '/login?googleError=email-unverified');
            }
            return next(error);
        }
    });

    router.post('/signup', async (req, res, next) => {
        const { email, password } = req.body;
        if (
            typeof email !== 'string' ||
            !email.trim() ||
            typeof password !== 'string' ||
            !password
        ) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        try {
            const user = await injectedAuthService.signup(email.trim(), password);
            return res.status(201).json({ message: 'Account created', user });
        } catch (error) {
            if (error.code === 'EMAIL_TAKEN') {
                return res.status(409).json({ error: error.message });
            }
            return next(error);
        }
    });

    router.post('/logout', (req, res, next) => {
        req.session.destroy((error) => {
            if (error) {
                return next(error);
            }
            res.clearCookie('connect.sid');
            return res.json({ message: 'Logged out successfully' });
        });
    });

    router.get('/me', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        try {
            const googleAccount = await injectedAuthService.getGoogleAccountStatus(
                req.session.user.id
            );
            return res.json({ user: req.session.user, googleAccount });
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

module.exports = { createAuthRouter };
