# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: read src/public/css/site.css: spacing and font sizes come from CSS custom properties defined once in :root, and the rules use var(...) instead of raw sizes.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Chrome DevTools device toolbar on the live events page at 380, 768 and 1280 px; no horizontal scrollbar and no overlap (docs/ui/responsive-380.JPG).
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Lighthouse on the live site reported CLS 0; with Slow 4G the loading text sits where the cards appear.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: DevTools Network throttling Slow 4G on the live events page, reload; "Loading events…" shows first (docs/ui/loading.JPG).
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: deleted all events in the local database and opened /events; it says "No upcoming events yet. Check back later." (docs/ui/empty.JPG).
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: DevTools → Block request URL on /api/events, reload; it says "Could not load events. Please try again." (docs/ui/error.JPG).
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: pressed Register on the live site; "You are registered" appears, free places drop by one and the button becomes Cancel without a reload (docs/ui/success.JPG).

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: on the live site with Tab, Shift+Tab and Enter only: signed in, registered for an event, signed out.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: while tabbing through the same flow every focused input, link and button showed an outline; site.css defines a :focus-visible style.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Lighthouse Accessibility in Chrome DevTools on the live site, score 96, no contrast failures.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: Lighthouse Accessibility reported no missing form labels; every input on /login and /events has a <label for=...>.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: Lighthouse reported no title or lang issues; checks/ex4.mjs reports a real page title on the live URL.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: Lighthouse reported no touch target issues; buttons and links have a min-height of 44px in site.css.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: pressed Suggest description as the organizer on the live site; the button shows that it is working until the draft arrives (docs/ui/model-thinking.JPG).
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: when the model is unavailable the draft is a template marked "Suggested without the model" and the create form stays usable (docs/ui/model-fallback.JPG).
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: the draft lands in an editable field labelled as a suggestion, and nothing is saved until Create.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: dark mode follows the system setting through prefers-color-scheme, because the app has no account settings page and most users already chose a theme for their device; checked with DevTools Rendering → prefers-color-scheme: dark (docs/ui/dark.JPG).

## Evidence

![Loading](ui/loading.JPG)
![Empty](ui/empty.JPG)
![Error](ui/error.JPG)
![Success](ui/success.JPG)
![Waterfall](ui/waterfall.JPG)
![Model thinking](ui/model-thinking.JPG)
![Model fallback](ui/model-fallback.JPG)
![Lighthouse](ui/lighthouse.JPG)
![380 px](ui/responsive-380.JPG)
![Dark mode](ui/dark.JPG)
![CI coverage job red after a skipped test](ui/ci-coverage-red.JPG)
![CI green after restoring the test](ui/ci-green.JPG)
![CI red for a broken test](ui/ci-red-no-deploy-github.png)
![Render did not deploy the red commit](ui/ci-red-no-deploy-render.JPG)
