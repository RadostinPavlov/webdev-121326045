# Readiness report: ClubEvents

## 1. Live URL and how to verify it
- Live URL: https://webdev-121326045.onrender.com (Render, free web service, Docker, Frankfurt; database on Neon, Frankfurt).
- `curl -s https://webdev-121326045.onrender.com/health` returns `{"status":"ok","db":"ok"}` with 200.
  How I checked: ran the command on 2026-11-30 from the codespace; `node checks/ex4.mjs` also reports the live `/health` as 200 and the page title as real.
- The site is served over HTTPS with no browser warning, and `/` redirects to `/events` and then to `/login`.
  How I checked: opened the URL in a private Chrome window; `curl -L` on the root returned `200 text/html`.
- Deploys: Auto-Deploy is set to "After CI Checks Pass". A commit with a failing test (d91d350, CI run #16 red) was not deployed; the next green commit was.
  How I checked: GitHub Actions showed run #16 red, and Render Events showed no deploy for d91d350.
- The free instance sleeps after inactivity; the first request after sleep can take about 50 seconds.
  How I checked: Render shows this notice on the service page; the first load after a pause was slow, the second took 616 ms.

## 2. Environment variables
| Variable | Required | Where the real value lives | Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | Render Environment (Neon connection string) | the app exits with `missing DATABASE_URL: see .env.example` if it is missing |
| `SESSION_SECRET` | yes | Render Environment (generated in Render) | the app exits with `missing SESSION_SECRET: see .env.example` |
| `PUBLIC_BASE_URL` | for Google sign-in | Render Environment | base of the OAuth redirect URI |
| `NODE_ENV` | no | Render Environment (`production`) | turns on the secure session cookie behind Render's proxy |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Render Environment (Google Cloud OAuth client) | without them the Google button is hidden and the Google routes return 404 |
| `GEMINI_API_KEY` | no | Render Environment (Google AI Studio) | without it the model feature uses its fallback |
| `MODEL_NAME` | no | Render Environment (`gemini-3-flash-preview`) | |
| `MCP_TOKEN` | no | local `.env` only | the MCP server runs locally, not on Render |
| `PORT` | no | set by Render | not in the dashboard |

How I checked: Copilot listed every `process.env` read with file and line; `SESSION_SECRET= npm start` stopped with `missing SESSION_SECRET: see .env.example`; `.env.example` holds placeholders only and `git check-ignore .env` prints `.env`.

## 3. What happens when things fail
- Database down: `/health` returns 503 and `{"status":"error","db":"down"}`.
  How I checked: ran the Docker image with `DATABASE_URL=postgresql://user:wrong@localhost:5432/none` and `curl -i /health`.
- Unknown page: one line, `Not found`.
  How I checked: `curl -s https://webdev-121326045.onrender.com/no-such-page`.
- Malformed JSON: 400 with `{"error":"Request body must be valid JSON."}`; the stack trace only appears in the server log.
  How I checked: `curl -X POST .../api/events -d '{"title": 12'` on the live site.
- Unauthenticated write: 401 `{"error":"Not signed in"}`, never 500.
  How I checked: `curl -X POST .../api/events -d '{}'` on the live site.
- Bad deploy: a broken test blocks the deploy (section 1). A rollback in Render took about 12 minutes until the old version was live, and the rollback switched Auto-Deploy off, so I switched it back to "After CI Checks Pass".
  How I checked: pushed a visible heading change, then used Rollback in Render Events and timed it.
- Data survives a deploy: an event "Persistence check" created on the live site was still there after Manual Deploy → Deploy latest commit.
  How I checked: created it as the organizer, redeployed, reloaded the page.

## 4. Four states of one screen
Screen: the events page (`/events`).
- Loading: "Loading events…" while `/api/events` is in flight. How I checked: Chrome DevTools, Network throttling Slow 4G, reload (`docs/ui/loading.JPG`).
- Empty: "No upcoming events yet. Check back later." How I checked: in the codespace with all events deleted from the local database, because the live database has events (`docs/ui/empty.JPG`).
- Error: "Could not load events. Please try again." How I checked: DevTools → Block request URL on `/api/events`, reload (`docs/ui/error.JPG`).
- Success: "You are registered" and the free places drop by one without a reload. How I checked: pressed Register on the live site (`docs/ui/success.JPG`).

## 5. Request waterfall
- 14 requests, Finish 616 ms, with Disable cache on and no throttling, on a warm instance.
  How I checked: Chrome DevTools Network on the live events page (`docs/ui/waterfall.JPG`).
- The HTML arrives first; `site.css`, `events-view.js`, `organizer-view.js` and `events.js` wait for it; `/api/auth/me` and `/api/events` start only after `events.js` has run, so the data is the last step of the chain.
- On a cold instance the first request waits for Render to wake the service (about 50 s), which dwarfs everything else.

## 6. Security basics checked
- Another member's registration cannot be cancelled: member2 deleting member's registration got 403 "You are not allowed to cancel this registration"; the owner then got 200.
  How I checked: two cookie jars in `/tmp` and `curl` against the live site, cookies deleted afterwards.
- No session gives 401 before the service runs; a non-organizer creating an event or asking for a model draft gets 403 from the service.
  How I checked: the route tests (AC-15, AC-6, AC-24) and the live `curl` above.
- Passwords are stored as salted scrypt hashes compared with `timingSafeEqual`; the MCP token is stored only as a SHA-256 hash.
  How I checked: `select left(password_hash, 10) from users` shows a hash; `mcp_tokens.token_hash` is 64 hex characters.
- Google sign-in uses state and PKCE (S256), regenerates the session, accepts only a verified email and never merges accounts by matching email.
  How I checked: signed in with Google on the live site in a private window; the Google sign-in tests run against a fake Google client.
- Secrets: no real secret in git history. How I checked: `git log -p | grep -i -E "secret|password|token|api_key"` shows only variable names, placeholders and the seed password noted in section 7.
- Cookies: `HttpOnly`, and `Secure` in production behind Render's proxy (`trust proxy`).

## 7. Known gaps, ranked by risk
1. Seed accounts with a published password on the live site. `member@example.com`, `member2@example.com` and `organizer@example.com` all use `password123`, which is in README.md, so anyone can sign in as the organizer and create events. Next step: stop seeding these accounts in production, delete them from Neon, and create the organizer by hand with a strong password. Done on 2026-12-06 for the live site: the three passwords on Neon were replaced with random ones and `password123` now gets 401 (checked with curl); `db:setup` would still create them with the old password.
2. Migrations are not part of the deploy. I applied them to Neon by hand from the codespace (and needed `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000` to connect). A deploy whose code needs a new migration will fail until someone remembers to run it. Next step: run `npm run db:migrate` at container start or as a pre-deploy step.
3. Slow recovery. A rollback took about 12 minutes and switched Auto-Deploy off; a sleeping free instance needs about 50 s for the first request. Next step: a paid instance, and a written rollback checklist that ends with re-enabling Auto-Deploy.
4. `npm run db:setup` empties every table before seeding. Run against Neon by mistake, it deletes all real data. Next step: refuse to seed when `NODE_ENV=production`. Done on 2026-12-06 (partner review R1): `db:setup` refuses any database that is not on this machine unless `ALLOW_DB_RESET=yes`.
5. API answers can be cached by the browser. `/api/auth/me` came back 304 and the page showed an outdated account state after Google sign-in. Next step: `Cache-Control: no-store` on every `/api` response.
6. No rate limit on sign-in or on the model routes, so passwords can be guessed and the model key can be spent. Next step: a per-IP limit on `/api/auth/login` and the two model routes.
7. The empty state could only be shown on the local copy, not on the live site.
8. From the partner review, accepted but not fixed: the organizer form loses what was typed when the page redraws (R5); keyboard focus is lost after Register or Cancel (R6); success messages use the error colour (R7); a failed Google sign-in shows raw JSON and calls to Google have no timeout (R8); emails are not normalised or validated and there is no minimum password length (R14); the model fallback leaves no line in the log (R16).

## 8. Model feature
- What it does: drafts an event description from title, date, venue, audience and notes, and extracts title, date, venue and capacity from a poster image. Nothing is saved until the organizer presses Create.
- What data leaves the app and goes to Google's Gemini API: the event fields the organizer typed (title, date, venue, audience, notes) and, for poster extraction, the uploaded image. No user email, name, password, session or registration data is sent. Only organizers can trigger it.
- Price per request: `gemini-3-flash-preview` lists $0.50 per 1M input tokens and $3.00 per 1M output tokens (checked 2026-11-19). A description draft is about 300 input and 150 output tokens, so about $0.0006; a poster extraction with one image is about 1,500 input and 100 output tokens, so about $0.001. These are estimates from the prompt length, not measured usage.
- When the provider is down: every call has a 10-second timeout. A missing key, timeout, network error, 429 rate limit or invalid output becomes one `ModelUnavailableError`, and the service falls back: a template description marked "Suggested without the model", or empty poster fields with a message to fill the form by hand. The rest of the page keeps working.
  How I checked: the service tests with a fake client for each failure; on the live site the draft appeared while the button showed that it was working (`docs/ui/model-thinking.JPG`, `docs/ui/model-fallback.JPG`).
- The model output is checked before it is shown: the description must be plain text under a length limit; a poster date must be a real future date and the capacity a positive whole number, otherwise that field stays empty.

## 9. MCP
- Tools: `list_upcoming_events`, `register_for_event`, `cancel_registration` (plus the two Exercise 1 lecture tools). Each calls the same functions in `src/services/event.service.js` as the HTTP routes, so the same capacity, past-event and ownership rules apply.
- Who may call them: whoever holds `MCP_TOKEN`. The token is looked up by its SHA-256 hash in `mcp_tokens` and grants exactly what that user may do, here `member@example.com`: list events, register and cancel their own registrations. It cannot create events or cancel someone else's registration. A missing or wrong token returns a tool error.
- Production: the MCP server is not deployed. It speaks stdio, so it runs as a local process started by the agent (`npm run --silent mcp`) against whichever database `DATABASE_URL` points to. Exposing it publicly would need an HTTP transport and per-user tokens, which is out of scope for now.
  How I checked: `node mcp-server/check.mjs -- npm run --silent mcp` passes 12/12, also without `.env`; a real run against the database listed the events and refused a call without a token.
