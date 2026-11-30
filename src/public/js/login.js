(function (root, factory) {
    const page = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = page;
    } else {
        root.LoginPage = page;
    }

    if (typeof document !== 'undefined') {
        page.mount(document, root);
    }
}(globalThis, function () {
    function createLoginPage({
        fetch,
        redirect,
        showLoginMessage,
        showSignupMessage,
        showGoogleButton = () => {}
    }) {
        async function checkGoogleAvailability() {
            try {
                const response = await fetch('/api/auth/google/status');
                showGoogleButton(response.ok);
            } catch {
                showGoogleButton(false);
            }
        }

        async function login(email, password) {
            try {
                const response = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password })
                });
                const result = await response.json();

                if (!response.ok) {
                    showLoginMessage(result.error || 'Login failed');
                    return;
                }
                redirect('/events');
            } catch (error) {
                console.error('Login request failed:', error);
                showLoginMessage('An error occurred. Please try again.');
            }
        }

        async function signup(email, password) {
            try {
                const response = await fetch('/api/auth/signup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password })
                });
                const result = await response.json();

                if (!response.ok) {
                    showSignupMessage(result.error || 'Sign-up failed');
                    return;
                }
                showSignupMessage(result.message || 'Account created');
            } catch (error) {
                console.error('Sign-up request failed:', error);
                showSignupMessage('An error occurred. Please try again.');
            }
        }

        return { login, signup, checkGoogleAvailability };
    }

    function mount(document, root) {
        const loginMessage = document.getElementById('loginMessage');
        const signupMessage = document.getElementById('signupMessage');
        const googleSignIn = document.getElementById('googleSignIn');
        const page = createLoginPage({
            fetch: root.fetch.bind(root),
            redirect(path) {
                root.location.href = path;
            },
            showLoginMessage(message) {
                loginMessage.textContent = message;
            },
            showSignupMessage(message) {
                signupMessage.textContent = message;
            },
            showGoogleButton(visible) {
                googleSignIn.hidden = !visible;
            }
        });

        const googleErrors = {
            'password-account': 'This email already has a password account. Sign in with your password and link Google from your account.',
            'identity-linked': 'This Google account is already linked to another account.',
            'email-unverified': 'Google must provide a verified email address.',
            'invalid-state': 'Google sign-in could not be verified. Please try again.',
            'link-session-expired': 'Your session expired. Sign in again to link Google.'
        };
        const googleError = new URLSearchParams(root.location.search).get('googleError');
        if (googleError && googleErrors[googleError]) {
            loginMessage.textContent = googleErrors[googleError];
        }
        page.checkGoogleAvailability();

        document.getElementById('loginForm').addEventListener('submit', (event) => {
            event.preventDefault();
            page.login(
                document.getElementById('loginEmail').value,
                document.getElementById('loginPassword').value
            );
        });

        document.getElementById('signupForm').addEventListener('submit', (event) => {
            event.preventDefault();
            page.signup(
                document.getElementById('signupEmail').value,
                document.getElementById('signupPassword').value
            );
        });
    }

    return { createLoginPage, mount };
}));
