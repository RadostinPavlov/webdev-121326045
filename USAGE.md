# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-10-28 | Gemini CLI | – | – | – | – (stats not recorded) |
| 2026-11-18 | Gemini CLI | 26949 | 96 | – | $0.0197 |
| 2026-11-18 | Gemini CLI | 27176 | 97 | – | $0.0197 |
| 2026-11-19 | Gemini CLI | 3980 | 63 | – | $0.0018 |
| 2026-11-20 | Gemini CLI | 1990 | 32 | – | $0.0007 |
| 2026-11-20 | Gemini CLI | 12473 | 101 | – | $0.0065 |
| 2026-11-20 | Gemini CLI | 263435 | 7758 | – | $0.1550 |
| 2026-11-22 | Gemini CLI | 324924 | 4863 | – | $0.1771 |
| 2026-11-23 | Gemini CLI | 28542 | 360 | – | $0.0151 |
| 2026-11-23 | Gemini CLI | 432 | 7 | – | $0.0001 |
| 2026-11-23 | Copilot | – | – | 2% of monthly included credits used (Copilot Free, cumulative) | |
| 2026-11-25 | Copilot | – | – | 25% of monthly included credits used (cumulative) | |
| 2026-11-27 | Copilot | – | – | 32% of monthly included credits used (cumulative) | |
| 2026-11-30 | Copilot | – | – | 36% of monthly included credits used (cumulative) | |
| 2026-12-05 | Gemini CLI (Pass A, gemini-3.5-flash-lite; 6 failed attempts on gemini-3.8-flash with 0 tokens) | 484157 (414880 cached) | 4043 | – | $0.0309 |
| 2026-12-05 | Copilot (Pass B) | – | – | 1% of monthly included credits used (cumulative; the counter reset on 1 December) | |
| 2026-12-06 | Claude (claude.ai chat, Opus) | – | – | – (the chat shows no token count) | |

Price list: Gemini API paid tier (ai.google.dev/gemini-api/docs/pricing), checked 2026-11-19:
gemini-3.8-flash $0.75 / $3.75; gemini-3.5-flash-lite $0.30 / $2.50; gemini-3-flash-preview $0.50 / $3.00 per 1M input/output. Cached tokens not counted.

Copilot Free shows only the percentage of the monthly included credits, not tokens; each Copilot row records the cumulative percentage after the session, so the difference between rows is that session's share. No list-price cost is given for them.