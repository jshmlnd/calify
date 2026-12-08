# Calify Web Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Calify in a browser at `https://play.calify.zjkm.tech`, behaving like the desktop app.

**Architecture:** The existing Vite build is served as-is by a new assets-only Cloudflare Worker. Browser-only behaviour lives in one new pure module, `src/web.js`, and every change is gated on `isWeb()` (or a browser feature check) so Windows and Android behave as before.

**Tech Stack:** React 19, Vite 8, `node --test`, Supabase Auth (Google PKCE), wrangler.

**Spec:** `docs/superpowers/specs/2026-12-08-calify-web-player-design.md`

## Global Constraints

- Web address: `https://play.calify.zjkm.tech`; join link: `https://play.calify.zjkm.tech/?join=CALI-0000`.
- Confirm text, exact: `Join the Listen together session CALI-0000?` (with the real code). No link joins without asking.
- Windows and Android behaviour must not change.
- No new npm dependencies. No PWA, uploads or sync.
- `site/` (except `site/public/calify/join/` and `.../privacy/`), `README.md`, `.claude/launch.json` and `src/Calify.png` hold the owner's uncommitted work: never `git add -A` or `git commit -a`.
- No deploy, push or Supabase setting change without the owner's approval.
- Code style: compact, no semicolons, 2-space indent.

## Review Focus

1. Ctrl+R, Ctrl+=, Ctrl+-, Ctrl+0 in a browser: the browser reloads and zooms (the app currently swallows them). Test in Task 1.
2. Opening a join link signed out, then signing in with Google: the code survives the redirect and is asked about once. Test in Task 2.
3. Browser storage blocked (strict privacy mode): the app still loads; only the remembered code is lost. Test in Task 2.
4. A junk code (`?join=abc`, `?join=%`): ignored, no prompt, removed from the address bar. Test in Task 2.
5. Deploying without `.env`: the deploy stops, instead of publishing a player with sign-in silently missing. Check in Task 3.

---

### Task 1: Browser behaviour (shortcuts, hosting guard, import notice)

**Files:**
- Create: `src/web.js`, `tests/web.test.js`
- Modify: `src/commands.js` (`pickLocalFiles`, `appMenu`, `onKey`), `src/views/Misc.jsx` (shortcuts dialog), `src/together/session.js` (`startSession`)

**Interfaces:**
- Produces in `src/web.js` (no imports that need a DOM, so node can load it):
  - `isWeb(w = globalThis.window): boolean`: true when there is no `w.calify` and `w.Capacitor?.isNativePlatform?.()` is not true
  - `browserKeeps(key: string): boolean`: true for `'n' 'r' '=' '+' '-' '0'`
  - `canHost(proto = globalThis.HTMLMediaElement?.prototype): boolean`: `captureStream` is a function

- [ ] **Step 1: Write the failing tests** in `tests/web.test.js`

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { isWeb, browserKeeps, canHost } from '../src/web.js'

test('isWeb is false in the desktop and Android apps', () => {
  assert.equal(isWeb({}), true)
  assert.equal(isWeb({ calify: {} }), false)
  assert.equal(isWeb({ Capacitor: { isNativePlatform: () => true } }), false)
  assert.equal(isWeb({ Capacitor: { isNativePlatform: () => false } }), true)
})

test('the browser keeps reload, new window and zoom keys', () => {
  for (const k of ['n', 'r', '=', '+', '-', '0']) assert.equal(browserKeeps(k), true, k)
  for (const k of ['l', 'f', 'p', 's', 'ArrowRight']) assert.equal(browserKeeps(k), false, k)
})

test('hosting needs captureStream', () => {
  assert.equal(canHost({ captureStream() {} }), true)
  assert.equal(canHost({ mozCaptureStream() {} }), false)
  assert.equal(canHost(undefined), false)
})
```

`canHost(undefined)` falls back to the default parameter; in node that is `undefined` too, so it must return false without throwing.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, cannot find `src/web.js`.
- [ ] **Step 3: Implement `src/web.js`.**
- [ ] **Step 4: Wire it in:**
  - `onKey`: when `isWeb()` and Ctrl is held and `browserKeeps(k)`, return before `preventDefault`.
  - `appMenu`: when `isWeb()`, leave `shortcut` off New Playlist, Repeat and the three zoom items. The shortcuts dialog in `Misc.jsx` drops the rows for Ctrl+N, Ctrl+R, Ctrl+=, Ctrl+-, Ctrl+0.
  - `startSession`: before anything else, `if (!canHost()) throw new Error('This browser can’t send audio to listeners. Host from Chrome, Edge or the Calify app.')` (`Together.jsx` already toasts the message).
  - `pickLocalFiles`: when `isWeb()` and `count > 0`, call `navigator.storage?.persist?.()` (ignore rejection) and end the success toast with `. They stay in this browser only.`
- [ ] **Step 5: Run** `npm test` and `npx vite build`. Expected: all pass, build succeeds.
- [ ] **Step 6: Commit** `src/web.js tests/web.test.js src/commands.js src/views/Misc.jsx src/together/session.js`: `feat: browser-friendly shortcuts, hosting guard and import notice`

### Task 2: Join a session from the browser

**Files:**
- Modify: `src/web.js`, `tests/web.test.js`, `src/App.jsx`, `site/public/calify/join/index.html`

**Interfaces:**
- Consumes: `isWeb()`; `normalizeCode(input)` from `./together/codes.js`; `join(input)` from `./parts/Together`; the existing `joinFromLink(code)` in `App.jsx` (move it to module scope; it already shows the confirm text).
- Produces in `src/web.js`:
  - `stashJoin(search: string, storage): string`: stores a valid `join` code under `calify.join` and returns `search` without the `join` parameter (`''` if nothing is left)
  - `takeJoin(storage): string | null`: returns the stored code once and removes it
  - Both swallow storage errors; `storage` is passed in, and the caller reads `sessionStorage` inside a try.

- [ ] **Step 1: Add the failing tests**

```js
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } }

test('a join code is stashed, removed from the address and taken once', () => {
  const s = mem()
  assert.equal(stashJoin('?join=cali-0042', s), '')
  assert.equal(stashJoin('', s), '')   // back from Google: the code is still there
  assert.equal(takeJoin(s), 'CALI-0042')
  assert.equal(takeJoin(s), null)
})

test('other parameters survive and junk codes are dropped', () => {
  const s = mem()
  assert.equal(stashJoin('?code=abc&join=CALI-0001', s), '?code=abc')
  takeJoin(s)
  for (const q of ['?join=abc', '?join=%', '?join=']) assert.equal(stashJoin(q, s), '', q)
  assert.equal(takeJoin(s), null)
})

test('blocked storage does not throw', () => {
  const bad = { getItem() { throw 1 }, setItem() { throw 1 }, removeItem() { throw 1 } }
  assert.equal(stashJoin('?join=CALI-0001', bad), '')
  assert.equal(takeJoin(bad), null)
  assert.equal(takeJoin(undefined), null)
})
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, `stashJoin` is not exported.
- [ ] **Step 3: Implement both** with `URLSearchParams`.
- [ ] **Step 4: Wire `App.jsx`**, web only:
  - In the startup effect, **before `initAuth()`** (which rewrites the address): note whether `location.search` has `code`, call `stashJoin`, and `history.replaceState` to `location.pathname` plus the returned string.
  - An effect on `user`: when `user` is set, `takeJoin` and pass any code to `joinFromLink`.
  - If a code is pending, there was no `code` parameter and `supabase.auth.getSession()` has no session: open the Together panel and toast `Sign in with Google to join CALI-0000`. Keep the code stored.
- [ ] **Step 5: Join page.** Add `<a id="web">Open in browser</a>` after `#open`, `href = 'https://play.calify.zjkm.tech/?join=' + code`; remove it when the code is invalid, as `#open` is.
- [ ] **Step 6: Run** `npm test` and `npx vite build`. Then in `npx vite preview` in a browser, signed out, open `/?join=CALI-0001`: the address loses `join`, the Together panel opens with the sign-in toast, and Ctrl+R reloads.
- [ ] **Step 7: Commit** the four files: `feat: join Listen together from the web player`

### Task 3: Hosting, privacy page and README

**Files:**
- Create: `web/wrangler.toml`, `scripts/deploy-web.mjs`
- Modify: `package.json` (script `"deploy:web": "node scripts/deploy-web.mjs"`), `site/public/calify/privacy/index.html`, `README.md`

**Interfaces:**
- Produces: `npm run deploy:web [-- --dry-run]`

- [ ] **Step 1: `web/wrangler.toml`**

```toml
name = "calify-web"
compatibility_date = "2026-11-01"
routes = [{ pattern = "play.calify.zjkm.tech", custom_domain = true }]

[assets]
directory = "../dist"
```

- [ ] **Step 2: `scripts/deploy-web.mjs`:** read env with Vite's `loadEnv('production', root, 'VITE_')`; if `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is missing, print which and exit 1 (never print values). Otherwise run `npx vite build`, then `npx wrangler deploy -c web/wrangler.toml`, forwarding `--dry-run`; stop on the first failure.
- [ ] **Step 3: Check the guard and the config.** Run `npm run deploy:web -- --dry-run`: expected to build and end with wrangler's dry-run notice. Run it again after temporarily renaming `.env`: expected exit 1 naming both variables. Restore `.env` and confirm it is back.
- [ ] **Step 4: Privacy page:** add a section: the web player at `play.calify.zjkm.tech` is served by Cloudflare; imported music is kept in that browser's storage, is never uploaded, and is lost if the site's data is cleared. In "What we store…", leave the rest as is.
- [ ] **Step 5: README:** add the web player address, what differs from desktop (no miniplayer or in-app updates, songs stay in that browser, hosting needs Chrome or Edge), and deploying with `npm run deploy:web` after adding `https://play.calify.zjkm.tech` to Supabase Auth's redirect allow-list. Leave README uncommitted (it holds the owner's edits).
- [ ] **Step 6: Commit** `web/wrangler.toml scripts/deploy-web.mjs package.json site/public/calify/privacy/index.html`: `feat: deploy the web player to play.calify.zjkm.tech`

## After the tasks (owner approval needed)

1. Add `https://play.calify.zjkm.tech` to Supabase Auth → URL Configuration → Redirect URLs.
2. `npm run deploy:web`.
3. The join and privacy pages ship with `cd site && npm run deploy`, which **also publishes the unfinished landing page**. Do it only when the owner says the landing page is ready.
4. Live checks: import and play, sign in, join from a link signed in and signed out, host from Chrome or Edge.
