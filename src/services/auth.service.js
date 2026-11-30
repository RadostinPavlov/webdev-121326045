const crypto = require('node:crypto');
const userDb = require('../db/user.db');
const mcpTokenDb = require('../db/caller-token.db');
const passwordService = require('./password');

function createAuthService(data, passwords = passwordService) {
    return {
        async login(email, password) {
            const user = await data.findUserByEmail(email);
            if (!user || !user.password_hash) {
                return null;
            }

            const isValid = await passwords.verifyPassword(password, user.password_hash);
            if (!isValid) {
                return null;
            }

            return { id: user.id, email: user.email, role: user.role };
        },

        async verifyPassword(userId, password) {
            const user = await data.findUserById(userId);
            if (!user || !user.password_hash) {
                return false;
            }
            return passwords.verifyPassword(password, user.password_hash);
        },

        async getGoogleAccountStatus(userId) {
            const status = await data.getGoogleAccountStatus(userId);
            if (!status) {
                throw new Error('Signed-in user could not be found');
            }
            return status;
        },

        async signup(email, password) {
            const passwordHash = await passwords.hashPassword(password);
            const user = await data.createUser(email, passwordHash);

            if (user?.error === 'EMAIL_TAKEN') {
                const error = new Error('Email is already registered');
                error.code = 'EMAIL_TAKEN';
                throw error;
            }

            return { id: user.id, email: user.email, role: user.role };
        },

        async authenticateGoogle(identity) {
            requireVerifiedIdentity(identity);
            const linkedUser = await data.findUserByGoogleIdentity('google', identity.sub);
            if (linkedUser) {
                return publicUser(linkedUser);
            }

            const emailUser = await data.findUserByEmail(identity.email);
            if (emailUser) {
                throw accountConflictError(emailUser.password_hash
                    ? 'EMAIL_HAS_PASSWORD_ACCOUNT'
                    : 'EMAIL_ALREADY_REGISTERED');
            }

            const result = await data.createGoogleUser(
                identity.email,
                'google',
                identity.sub
            );
            if (result?.error === 'IDENTITY_TAKEN') {
                const racedUser = await data.findUserByGoogleIdentity('google', identity.sub);
                if (racedUser) {
                    return publicUser(racedUser);
                }
                throw accountConflictError('GOOGLE_IDENTITY_LINKED');
            }
            if (result?.error === 'EMAIL_TAKEN') {
                throw accountConflictError('EMAIL_HAS_PASSWORD_ACCOUNT');
            }
            return publicUser(result);
        },

        async linkGoogle(userId, identity) {
            requireVerifiedIdentity(identity);
            const linkedUser = await data.findUserByGoogleIdentity('google', identity.sub);
            if (linkedUser && linkedUser.id !== userId) {
                throw accountConflictError('GOOGLE_IDENTITY_LINKED');
            }

            const result = await data.linkGoogleIdentity(userId, 'google', identity.sub);
            if (result?.error === 'IDENTITY_TAKEN') {
                throw accountConflictError('GOOGLE_IDENTITY_LINKED');
            }
            return true;
        }
    };
}

function requireVerifiedIdentity(identity) {
    if (
        !identity ||
        typeof identity.sub !== 'string' ||
        !identity.sub ||
        typeof identity.email !== 'string' ||
        !identity.email ||
        identity.email_verified !== true
    ) {
        const error = new Error('Google must provide a verified email address');
        error.code = 'GOOGLE_EMAIL_NOT_VERIFIED';
        throw error;
    }
}

function publicUser(user) {
    if (!user) {
        throw new Error('Google identity could not be associated with an account');
    }
    return { id: user.id, email: user.email, role: user.role };
}

function accountConflictError(code) {
    const message = code === 'EMAIL_HAS_PASSWORD_ACCOUNT'
        ? 'This email already has a password account. Sign in with your password and link Google from your account.'
        : code === 'GOOGLE_IDENTITY_LINKED'
            ? 'This Google account is already linked to another account.'
            : 'An account with this email already exists.';
    const error = new Error(message);
    error.code = code;
    return error;
}

function createTokenService(data) {
    return {
        async getUserForToken(token) {
            if (typeof token !== 'string' || token.length === 0) {
                return null;
            }

            const tokenHash = crypto
                .createHash('sha256')
                .update(token, 'utf8')
                .digest('hex');
            const user = await data.findUserByTokenHash(tokenHash);

            if (!user) {
                return null;
            }

            return { id: user.id, email: user.email, role: user.role };
        }
    };
}

const tokenService = createTokenService(mcpTokenDb);
const authService = createAuthService(userDb);

module.exports = {
    ...authService,
    ...tokenService,
    createAuthService,
    createTokenService
};
