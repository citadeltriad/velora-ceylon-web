# Velora Ceylon (working name)

Luxury, private-access website for a highland retreat in Badulla, Sri Lanka.
The brand name is a placeholder and will change.

## What's here

A static site, no build step, plus the **Estate Office** (`/manage`), the private project management system described further down.

The public site:

- `index.html`: the whole page (HTML, CSS and JavaScript inline)
  - cinematic hero with five cross-fading scenes, gold Cinzel wordmark and a private-email gate
  - The Sanctuary; The Residences, a switcher for Pavilion, Hill House and The Bungalow, each with its own photo, sizes and an "Enquire" link that fills in the form; Experiences; a Dunhinda Falls band; Badulla heritage
  - When to come: a month-by-month guide to Badulla's usual weather (a pattern, not a forecast; check it before launch)
  - Moments: a sideways gallery that opens full screen (arrow keys and swipe work)
  - the private enquiry form (now asks which residence) and a footer with contacts, links and back to top
  - a slow, melancholic piano-and-strings loop written with Web Audio (no audio files). It fades in on the visitor's first tap or key press; SOUND pauses and resumes it, and the choice is remembered
  - a full-screen menu on phones and tablets (under 900px)
  - the enquiry form opens WhatsApp or the visitor's email app with the request written out. The numbers are in `CONTACT` in the page script: Citadel's for now, change them before launch
- `img/`: AI-generated mood photographs (WebP) and `share.jpg`, the link-preview image. Replace them with real photography of the property before launch.
- `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`: the gold V icon.
- `villa-3d/`: the interactive 3D villa (three.js, built and minified; loaded only when a visitor taps "Explore in 3D").
  - A small script at the top of `villa-3d/index.html` picks a quality level for each device: `high` (computers, about 9 MB), `mid` (phones, tablets, built-in laptop graphics) and `low` (basic or old phones). Phones use the lighter files in `assets/lite/`, under 5 MB. Try one with `?q=low`, `?q=mid`, `?q=high` or `?q=none`.
  - The viewer lowers its own quality if a device cannot keep up, restarts by itself if the phone takes the graphics memory back, and shows the finished pictures in `assets/stills/` while loading or where 3D cannot run.
  - It opens full screen in an iframe and is removed again on close, so it never slows the rest of the page.
  - Options in the iframe URL: `?time=evening`, `?view=top|street|pool`, `?labels=0|1`, `?title=0`, `?ui=0`, `?ao=0` (no soft contact shading).
  - The two cars load after the first frame. Soft contact shading runs on computers only and switches itself off when the frame rate is low.
  - Its script and models start downloading quietly once a visitor scrolls near the 3D section (skipped on data saver and 2G). Phones fetch only the script and the first picture until the button is touched.
  - Plants, furniture and textures come from Poly Haven (CC0). The BMW X5 (by BMW) and Toyota Prius (by Doz3) are CC BY 4.0: keep the credit line and `credits.html`.
  - When the script changes, raise the `?v=` number in `villa-3d/index.html` and in the warm-up list in `index.html`.
  - Source and build tools are kept outside this repo.
  - Host the site over http(s): the 3D files do not load from a double-clicked `index.html`.

Fonts: Cinzel (wordmark and small caps), Cormorant Garamond (text) and Noto Serif Sinhala, from Google Fonts.

## Hosting

A Cloudflare Worker (`wrangler.jsonc`) that serves the static files and runs code only for `/manage/api`, deployed by Cloudflare from `main`.
`.assetsignore` keeps this README and the config off the site; `_headers` sets security and cache headers.
The page has `noindex` while it is a concept, and the link-preview tags use the workers.dev address: update both at launch.

## Run locally

```sh
npx serve .        # the public site only
npx wrangler dev   # with the Estate Office and a local database
```

## Estate Office (`/manage`)

Project management for the team and the client: overview, tasks (board and list), timeline with dependencies, calendar, decisions, documents, risks, money in LKR, reports and people. Plain JavaScript, no build step, no packages.

- `manage/`: the pages. `app.js` (addresses, clicks, board dragging), `views.js` (each page), `dialogs.js` (forms and panels), `photos.js`, `forms.js`, `store.js`, `auth.js`, `login.js`, `lib.js`, `style.css`
- `worker/`: the API at `/manage/api`. `index.js` (addresses and permissions), `auth.js` (sign-in, invitations, accounts), `schema.js` (database), `seed.js` (the launch plan from the client brief)
- `tests/`: `node --test tests/*.test.mjs` starts throwaway copies of both offices and checks permissions, sign-in, news, photos and data rules

**Database.** Cloudflare D1. `velora-estate-office-asia`, created in the dashboard in Asia-Pacific and named by its ID in `wrangler.jsonc`. The Worker creates its tables on the first visit. To change the schema, add a new entry to `MIGRATIONS` in `worker/schema.js`; never edit one that is live. To take a backup: `npx wrangler d1 export velora-estate-office-asia --remote --output backup.sql`.

Cloudflare also keeps every past minute of both databases, for 7 days on its free plan and 30 days on the paid one. To go back: `npx wrangler d1 time-travel restore estate-office-asia --timestamp=2026-12-23T10:00:00Z` (or `velora-estate-office-asia`). It replaces the whole database, so export first.

**Limits of the free plan.** The databases of one Cloudflare account may read 5 million rows a day together. After that every request fails until midnight UTC (05:30 in Sri Lanka). Loading a project with 750 tasks reads about 8,000 rows, so an open page asks only `GET /rev` every 30 seconds (3 rows) and loads the rest when that number has gone up. Every saved change raises it: keep that when you add an address to `worker/index.js`. An address marked `"quiet"` does not, because it only matters to the person who called it.

**Where it runs.** Both databases are in Asia-Pacific, near Sri Lanka, and `placement` in both `wrangler.jsonc` files runs the API beside them, in Singapore. A database cannot move: to change the region, create a new one there, copy the data with `d1 export` and `d1 execute --file`, and change the ID and the placement. The first two, `estate-office` and `velora-estate-office` in North America, were never used and can be deleted.

**First account.** Open `/manage/#/setup/<setup code>` once. The code is not in this repository, only its SHA-256 in `wrangler.jsonc` (`SETUP_CODE_HASH`). It stops working as soon as an owner exists. To make a new code, replace the hash: `printf %s "new code" | sha256sum`.

**Roles.** Owner: everything. Manager: everything except accounts. Member: tasks, decisions, risks, documents and time, no money. Client: only shared items on their own projects, and can comment and answer decisions. Permissions are enforced in the Worker, not only hidden on the page.

**The client's view of the name.** Client accounts and client reports show the project's "Name the client sees", not its real name. The web address still contains "velora" until the site moves to its own domain.

**The estate's own office.** `estate/wrangler.jsonc` deploys the same program a second time as the Worker `estate-office`, for the owners of the estate and their staff. It has its own address, database, accounts and setup code, opens with one empty project, has no client accounts, and never loads the launch plan or serves the public site. Its roles are Owner, Manager and Staff. In Cloudflare it is a second Worker connected to this repository, with the root directory `/estate`.

**Repeating jobs.** A task can repeat daily, Monday to Friday, weekly or monthly (`worker/repeat.js`). Marking it done adds the next one, with the same person, stage and steps. The next date is always ahead of today in Sri Lanka. Finished repeats leave the pages after 30 days but stay in the database.

**Photos.** Tasks hold up to 20 photos each, for the team only: clients never see them. The browser makes a picture small before sending it (at most 1,440 pixels and about 300 KB, without the place where it was taken), so a weak line can carry it. They are kept in the database as text, in the `photos` table, because that needs nothing else to be switched on in Cloudflare. A free database holds 500 MB and stops at that point, so photos are refused from 400 MB, which is more than 1,000 pictures. On the paid plan a database holds 10 GB: add a `PHOTO_SPACE_MB` variable (such as `"9000"`) to the `vars` in `wrangler.jsonc`.

**New for you.** My work begins with what happened since someone last looked: jobs given to them, changed due dates, comments, photos, finished work and answers. A number on My work and on the Menu button shows how many. Opening an item takes it off the list, and anything older than 30 days goes by itself. Managers and owners can switch My work to everyone's work. Nothing is sent by email or to the phone.

**On a phone.** The menu has "Add to home screen", which gives the office its own icon and opens it like an app. People stay signed in for 60 days after they last opened it.

**Signing in.** With an email address or a phone number. Numbers are written one way, `+94771234567`, by `manage/login.js`, which both the browser and the Worker use. Do not change how it writes them: the password is mixed with that text, so people could no longer sign in.

**Passwords.** Stretched in the browser (PBKDF2, 600,000 rounds) and hashed again with a salt in the Worker, so the Worker stays within the free plan's CPU limit. There is no email service: owners send invitation and new-password links themselves. Keep at least two owners, because only an owner can help another owner back in. Turning an account off asks who takes over the open tasks, with the repeating ones, and the open decisions and risks.

Branch previews have no database, so `/manage` shows a notice there.

## Before launch

- [ ] Final brand name, logo and copy
- [ ] Real figures (residences, acreage, altitude) and travel times
- [ ] Real photography
- [ ] Velora's own WhatsApp number and email in `CONTACT` (the forms use Citadel's for now)
- [ ] Remove `noindex` and change the link-preview address to the real domain
- [ ] Domain, analytics and privacy notice
