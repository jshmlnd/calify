# Calify web player

## Intent
Run Calify in a browser, "similar to Calify desktop": the same screens, library, playlists, accounts and Listen together, with nothing to install.

## Goals
1. `https://play.calify.zjkm.tech` serves the Calify app built from this repo's `src/`.
2. Import local files, play, make playlists, lyrics, themes, profiles, People, Report a bug and What's New work as on desktop.
3. Google sign-in works and returns to the web player.
4. Listen together: join in the browser; host where the browser supports it.
5. The join page has an **Open in browser** button that ends in a join request for that code.

## Non-goals
- No song catalog, no uploading music, no syncing the library between devices.
- No offline or installable web app (PWA).
- No floating miniplayer, in-app updates or native menus (reload gets the latest).
- No changes to the landing page in `site/` (only the join and privacy pages there).

## Anti-goals
- A second web codebase, or a change that alters how the Windows or Android apps behave.
- A link that joins a session without asking.

## Approaches
- **A. Own address, `play.calify.zjkm.tech` (picked).** Deploys on its own, leaves the unfinished landing page alone, keeps saved songs and sign-in apart from the marketing site. Costs a second deploy and one more sign-in redirect address.
- **B. `calify.zjkm.tech/app` inside the website.** One deploy, but each side's broken build blocks the other, and it reworks the `site/` setup.
- A separate web codebase was ruled out: it would drift from desktop.

## Design
- **Hosting:** an assets-only Cloudflare Worker with its own wrangler config, serving the root Vite build (`dist/`) on the custom domain `play.calify.zjkm.tech`. One npm script builds and deploys it. The build needs `.env` (Supabase URL and anon key).
- **Sign-in:** the browser path already redirects to `location.origin`. Add `https://play.calify.zjkm.tech` to Supabase's redirect allow-list.
- **Join link:** `https://play.calify.zjkm.tech/?join=CALI-0000`. The app reads the code, removes it from the address bar, asks "Join the Listen together session CALI-0000?" and joins. If signed out, it keeps the code through the Google redirect (`sessionStorage`) and asks after sign-in.
- **Join page:** adds **Open in browser** next to the existing buttons, for valid codes only.
- **Hosting Listen together:** needs `audio.captureStream()`. Where the browser lacks it, say so instead of starting a session that sends no sound.
- **Storage:** imported files stay in that browser. Ask the browser to keep them (`navigator.storage.persist()`), and say on the web import path that they stay in this browser only.
- **Layout:** narrow windows and phones get the existing mobile layout.
- **Privacy page and README:** cover the web player.

## Constraints
- Reuse the existing app; browser-only behaviour is gated so desktop and Android are unchanged.
- Publishing is outward-facing: the owner approves the first deploy.
- `site/` and `README.md` have uncommitted work by the owner; don't commit or overwrite it.

## Left to the builder
Worker name and config file location, exact wording, and how browser shortcut conflicts are labelled.

## Checks
`npm test` and the web build pass; in a real browser: import and play, sign in, join from the link both signed in and signed out, and host in Chrome or Edge.
