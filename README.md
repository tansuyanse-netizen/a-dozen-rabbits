# A Dozen Rabbits

> “Ideas are like rabbits. You get a couple and learn how to handle them, and pretty soon you have a dozen.” — John Steinbeck

**Ideas are like rabbits. Catch an idea, and it may lead to a dozen more...**

A hand-painted meadow full of rabbits. Each one carries a folded note with a small idea. Catch a rabbit with the carrot, watch the note unfold, then keep the idea, let it go, or grow a new one from it and release it back into the meadow for someone else.

## Running it

```bash
npm install
npm run dev            # http://localhost:5173
```

With no environment variables the site runs in **demo mode**: the 100 curated ideas are bundled, and contributions, reports and moderation are stored in your browser only. Open `/#/admin` to try moderation in demo mode.

### With Supabase (shared, persistent ideas)

Local development (needs Docker):

```bash
npx supabase start     # prints the API URL and anon key
npx supabase db reset  # applies supabase/migrations + supabase/seed.sql
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Hosted project:

```bash
npx supabase link --project-ref <your-ref>
npx supabase db push                      # runs the migration
psql "$DATABASE_URL" -f supabase/seed.sql # curated ideas + blocked terms (once)
```

Then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your hosting provider and run `npm run build`; `dist/` is a static site.

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | for shared mode | Project URL |
| `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`) | for shared mode | Public key only. Never expose the `service_role` key. |

### Making someone a meadow-keeper (admin)

1. Create the user in Supabase Studio → Authentication (email + password).
2. In the SQL editor: `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
3. Sign in at `/#/admin` to approve, decline or hide ideas and read reports.

Settings live in `public.app_settings`: `auto_approve` (default `false`, so community ideas wait for review) and `hide_after_reports` (default `3`). Add words to `public.blocked_terms` to reject them at submission.

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` builds and publishes the site on every push to `main` (or run it by hand from the Actions tab).

1. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions** (once).
2. Optional, for shared ideas: in **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY` (a public key only). Without them the site runs in demo mode: ideas, moderation and notebooks are saved only in each visitor's browser.
3. The site is served at `https://<owner>.github.io/<repo>/`; the moderation page is `…/#/admin`.

## How it works

| Area | Where |
| --- | --- |
| Meadow scaling & burrow positions | `src/meadow/` |
| Rabbit characters, behaviour state machine, rAF loop | `src/rabbits/` |
| Paper unfolding reveal | `src/paper/PaperReveal.tsx` |
| Add a rabbit, notebook, filter, intro | `src/ui/` |
| Moderation page | `src/admin/AdminPage.tsx` |
| Data access (Supabase or local demo) | `src/data/` |
| Schema, RLS, RPCs | `supabase/migrations/` |

- **Rabbits** are DOM buttons positioned every frame with `requestAnimationFrame`. Each has a personality (speed, shyness, curiosity, habits) and moves between actions: sitting, hopping, running, nibbling, sleeping, stretching, grooming, looking around, ear twitches, sniffing, standing, playful jumps, peeking from burrows, emerging and going home. They notice the carrot: shy ones run, curious ones come closer. To add a rabbit, add an entry to `CHARACTERS` in `src/rabbits/characters.ts`.
- **Catching** stops the rabbit, a folded note flies out and plays the ten unfold frames; the idea is HTML text laid over the last frame, so it is selectable and read by screen readers. With `prefers-reduced-motion` the note appears fully open and rabbits only glide.
- **Keyboard**: every rabbit is a focusable button (“Catch Clover, the white rabbit with a leaf”), and “Catch one for me” picks a rabbit for you. All dialogs are native `<dialog>` elements (focus trapped, Escape closes).
- **Thought bubbles**: now and then a resting or nibbling rabbit thinks aloud about the idea it carries, using the `teaser` on that idea (or, if it has none, one of a few category lines in `src/lib/teasers.ts`). The text is HTML laid over the painted bubble, which follows the rabbit, flips to stay on screen and avoids controls, other rabbits and other bubbles. A rabbit first thinks 15–35 s after arriving; each thought lasts 4–6 s, then at least 20 s of quiet. At most 2 bubbles show at once (1 on phones). Thoughts never show while a rabbit sleeps, hops, goes into a burrow or is being caught, and they pause while the paper or a form is open. Timings live in `THOUGHTS` in `src/rabbits/population.ts`.
- **How many rabbits**: the meadow shows a rotating sample of ideas, not one rabbit per idea. Target and maximum per screen size are in `POPULATION` (`src/rabbits/population.ts`): desktop 5–6 (max 8), tablet 3–4 (max 6), phone 2–3 (max 4). Rabbits arrive one at a time from burrows or the edges, sometimes wander off, and are replaced 3–8 s after a catch. Each visible rabbit carries a different idea, preferring ones you haven't caught yet and matching your chosen kinds of idea.
- **Community teasers**: “What is your rabbit thinking?” on the Add a rabbit form is optional (max 80 characters, no links). It is moderated with the rest of the idea and shown on the moderation page.
- **Notebook**, seen ideas, chosen categories and the intro note use `localStorage` only; no account is needed.
- **My rabbits** (a page in the notebook) lists the ideas released from this browser, with their status (resting in the burrow, in the meadow, taking a break, not released) and how many times they've been caught. Only the idea ids are stored locally; the status and catch count come from `get_released`, which returns just `id`, `status` and `discovery_count` for community ideas. The list doesn't follow someone to another device.

### Security and moderation

- The browser only holds the anon key. Tables are not readable or writable by `anon`; everything goes through `security definer` RPCs: `get_ideas`, `get_idea`, `record_discovery`, `submit_idea`, `report_idea`, `get_released`. `moderate_idea` requires a signed-in user listed in `public.admins`.
- Only `approved` ideas are ever returned to the public. New contributions are `pending` until approved.
- `submit_idea` re-validates everything server-side: lengths, category enum, no links or email addresses, blocked terms, duplicate titles, an approved parent, a honeypot field, a minimum 3 seconds of form time, and rate limits (3 per 10 minutes and 12 per day per visitor, 300 per hour site-wide). Visitors are identified by a salted SHA-256 hash of their IP address; raw IPs are not stored.
- Reports are one per visitor per idea (max 20 per hour); at 3 unresolved reports an idea is hidden until a meadow-keeper reviews it.

## Artwork

The four supplied watercolour sheets are in `art-source/`. `npm run assets` (Python 3 with Pillow, NumPy, SciPy) cuts them into transparent sprites in `public/assets/`, normalises the ten paper frames onto one canvas, removes the painted clouds from the sky so they can drift, and writes `src/generated/asset-manifest.json`. The six pose strips (hop, sit, nibble, sleep, into a burrow) and the blank thought bubble are in `art-source/poses/` and `art-source/thought-bubble.png`; `python3 scripts/extract_poses.py` cuts them into `public/assets/rabbits/<breed>/` and `public/assets/effects/`. Seed ideas, each with its teaser, live in `src/data/seed-ideas.json`; `npm run seed` regenerates `supabase/seed.sql`.

## Still to do

- **More rabbit poses**: each rabbit now has hop, sit, nibble, sleep and burrow poses; grooming, stretching and ear twitches are still done by transforming the sitting sprite. Dedicated frames would make them richer; drop them into `public/assets/rabbits/<name>/` and map them in `characters.ts`.
- **Burrow foreground**: rabbits sink into a burrow by clipping; a separate front-lip sprite for each burrow would let them disappear behind the rim more convincingly.
- **Email for meadow-keepers** when new ideas wait for review (e.g. a Supabase database webhook).
- **CAPTCHA** (e.g. Cloudflare Turnstile) if the honeypot and rate limits are not enough once the site is public.
