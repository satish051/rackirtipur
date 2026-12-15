# Bug report: Rotaract Club of Kirtipur website and admin CMS

Audit date: 2026-12-15 · Branch: `fix/bug-audit` · Phase 1 (audit only, no fixes yet)

## How the audit was done

- Read `server.js`, `notifier.js`, `init-db.js`, `prisma/schema.prisma`, `components/Dashboard.jsx`, `views/index.ejs`, all `seed*.js`, `extract_members.js`, `package.json`, `.gitignore`, and the relevant AdminJS and `@adminjs/express` library code.
- Started the app locally (`NODE_ENV=development`, port 3917) against the database in `.env`, and sent **read-only** requests only:
  - `GET /` → 200, 221 KB, **4.7 s** (9 database queries run one after another)
  - `GET /admin` → 302 to `/admin/login`; the custom component bundle builds fine
  - `POST /api/contact` with `{}` → 500 with a Prisma validation stack trace in the log (nothing was written)
  - No startup errors. Response headers include `X-Powered-By: Express`. No security headers.
- I did **not** log in to the admin, create records, or send any email. The `.env` database looks like the live Neon database.
- There is no Render config file (`render.yaml`) in the repo, so I couldn't check the Render settings. See the questions below.
- `git ls-remote` works without credentials, so **the GitHub repo is public**. The remote `HEAD` (`df67bdb`) is ahead of local `main` (`7893501`): someone has pushed since your last fetch.
- Your uncommitted `server.js` change (moving the login welcome text to `components.Login.welcomeMessage`, the correct AdminJS 7 key) is committed as-is in `0906724`.

## Findings

Severity key: **Critical**: active data or credential exposure, or a core feature that is completely broken. **High**: a real security hole or a feature that silently doesn't work. **Medium**: wrong behaviour in some cases, or defence-in-depth gaps. **Low**: minor or cosmetic.

| ID | Severity | File:line | Description | How to reproduce / why it's a bug | Proposed fix |
|---|---|---|---|---|---|
| B01 | **Critical** | `init.db` (committed in `9d5c3ff`, still tracked through `!init.db` in `.gitignore`) | The committed SQLite seed database contains an `EmailConfig` row with a **real-looking 16-character Gmail app password**, plus 22 member emails and 4 phone numbers. The repo is public. | `git ls-files init.db` lists it; reading the file shows `EmailConfig.appPassword` is set and has Gmail app-password format. I haven't printed the value. Anyone can clone the repo and send mail as the club's Gmail account. | **You, now:** revoke that app password in the Google account and create a new one. Then: `git rm --cached init.db`, remove `!init.db` from `.gitignore`, and purge the file from history (`git filter-repo`) followed by a force push. *Needs your OK (deletes a file, rewrites history).* `init.db` is only used by the old SQLite path in `init-db.js`, which is dead now that the app is on Postgres (B20). |
| B02 | **Critical** | `server.js:80` | **Event notification emails never send.** The hook checks `!response.record.errors`, but AdminJS sets `errors` to `{}` on success, and `!{}` is `false`. | `adminjs/lib/backend/adapters/record/base-record.js:39,288`: `errors` is always an object. Create an event: `[Notifier]` never appears in the log. | Use the same check as the bulk-email hook: `!Object.keys(response.record.errors \|\| {}).length`. **Must ship together with B03 and B04**, otherwise fixing it starts leaking member emails. |
| B03 | **Critical** (latent until B02 is fixed) | `notifier.js:36-40` | The event email puts **every member's address in the `To:` header** in a single message, so every recipient sees everyone else's email. | `to: emailList` is a comma-joined list. | Send one message per member (as bulk email does) or use `bcc`. |
| B04 | **High** | `notifier.js:8-14, 39, 55` | The event notifier reads `GMAIL_USER`/`GMAIL_PASS` from env, while every other email feature reads `EmailConfig` from the database. Neither env var is in `.env`, so even with B02 fixed it only logs "SKIPPED". | `.env` has only `DATABASE_URL`. | Make the notifier use the `EmailConfig` row (same transporter code as bulk email) and fall back to env vars only if no row exists. One shared `getTransporter()` helper. |
| B05 | **Critical** (if Render env vars are missing) | `server.js:295-309` | Admin login falls back to **`admin@example.com` / `password123`**, and the cookie secret falls back to a string that is published in this public repo. Locally, `.env` sets none of `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COOKIE_PASSWORD`. | If Render is missing any of them, anyone can log in to `/admin` with the defaults. | Refuse to start in production when `ADMIN_EMAIL`, `ADMIN_PASSWORD` or `COOKIE_PASSWORD` is missing (clear error message), and keep the defaults for development only. **Question Q1.** |
| B06 | **High** | `views/index.ejs:335-338`; `seed.js:6-35`; `server.js:392-398` | **Homepage stats ignore the database.** The template looks up keys `projects_completed`, `active_members`, `volunteer_hours`, but the seeded rows (and `defaultStats`) use `Projects Completed`, `Active Members`, `Volunteer Hours`. Editing a Stat in the admin does nothing. The page always shows the hard-coded 215 / 25 / 25000. | Verified in `init.db`: keys are `'Projects Completed'` etc. Change `value` in the admin and reload: no change. | Match on either form (normalise the key: lower-case, spaces to `_`) in the template. That changes no layout. The `iconSvg`/`iconBg`/`plusColor`/`modalId`/`hoverHint` fields are also unused (Q4). |
| B07 | **High** | `server.js:327-367` | **Contact form has no validation, length limits or rate limiting.** Anyone can post unlimited messages of any size (up to the 100 KB body limit), filling the database and flooding the club inbox. Missing fields cause a 500 with a Prisma stack trace in the logs. | `POST /api/contact` with `{}` → 500 (tested). A script can post thousands of messages. | Validate `name`/`email`/`message` (required, trimmed, max lengths, basic email format) → 400 on failure. Add a simple per-IP in-memory rate limit (for example 5 per 10 minutes) and a hidden honeypot field. No new dependency needed. Needs `trust proxy` (B12) for correct IPs. |
| B08 | **High** | `server.js:354-357` | Public input is placed straight into mail headers: `from: \`"${name}" <...>\``, `replyTo: email`, `subject: ...${name}`. A name with `"` and `<x@y>` can add addresses to the From header, and `replyTo` accepts any list of addresses. Nodemailer strips CR/LF, so classic header injection is blocked, but the parsing can still be manipulated. | Submit name `a" <evil@x.com>, "b`. | Use the object form `from: { name, address }` and validate `email` as a single address before using it as `replyTo`. |
| B09 | **Medium** | `server.js:150-167` | Bulk email sends one message at a time **inside the HTTP request**. With many members this can hit the browser or proxy timeout, and the admin sees an error even though sending continues. Gmail caps free accounts at about 500 recipients a day. `sentTo` counts successful SMTP handoffs (fine), but failures aren't reported to the admin. | 22 members today, so it's fine at the current size. | For now: report "sent X of Y, failed: N" in the notice. Bigger change (background job) goes under improvements. |
| B10 | **Medium** | `server.js:121-189` | A `BulkEmail` record can be **edited** afterwards (subject/body), which rewrites history of what was actually sent. Editing doesn't resend (good). It is still saved when every send fails (useful as a log, but `sentTo` = 0 isn't highlighted). | Open a sent bulk email and click Edit. | Make `subject`/`body` read-only on edit, or disable the `edit` action for `BulkEmail`. |
| B11 | **Medium** | `server.js:194-247` | `EmailConfig.appPassword` is shown in plain text in the AdminJS list, show and filter views and is sent to the browser. | Open Settings → Email Config. | Hide `appPassword` in list/show/filter (`isVisible: { list:false, show:false, filter:false, edit:true }`) and use a password input type. Encrypting it at rest would mean a schema change, so it goes under improvements. |
| B12 | **Medium** | `server.js:300-313` | Session setup: express-session's **MemoryStore** in production (leaks memory, and every Render restart or spin-down logs the admin out). The cookie has no `secure`/`sameSite` flags, `trust proxy` isn't set (needed behind Render's proxy for secure cookies and real client IPs), and `saveUninitialized: true` creates sessions for anonymous visitors to `/admin`. | Read the code. Express-session prints a MemoryStore warning when `NODE_ENV=production`. | Set `app.set('trust proxy', 1)`, `cookie: { httpOnly:true, sameSite:'lax', secure: production }`, `saveUninitialized:false`. A persistent store (`connect-pg-simple`) would be a **new dependency** (Q6). |
| B13 | **Medium** | `server.js:300-305` | The admin password is compared with `===` (not timing-safe), with no rate limit or lockout on `/admin/login`. **The returned admin object includes the password**, and AdminJS serialises `currentAdmin` into every admin page (`adminjs/lib/frontend/store/initialize-store.js:42`), so the password is in the page source. | View the source of any admin page after login. | Return `{ email }` only. Use `crypto.timingSafeEqual` on hashes, and add the same in-memory per-IP limiter as B07 to login POSTs. |
| B14 | **Medium** | `server.js:381`, `views/index.ejs:413` | **Timezone.** The server runs in UTC and the club is in UTC+05:45. (a) An event disappears from "upcoming" at its exact start time, not at the end of the day. (b) `toLocaleDateString` runs in UTC, so events between 00:00 and 05:44 Nepal time show **the previous day's date**. | An event on 16 Dec 05:00 NPT is stored as 15 Dec 23:15 UTC and shows "Dec 15". | Format with `timeZone: 'Asia/Kathmandu'`. Filter `date >= start of today in Nepal time`. Q3 covers whether "today's" events should stay until midnight. |
| B15 | **Medium** | `views/index.ejs:685, 728` | Board members without a photo use `https://via.placeholder.com/...`, which has shut down, so they get a **broken image**. | Remove a board member's image and look at the Board section. | Use a local placeholder or initials, like the members modal does (lines 1635-1639). *Changes the look slightly, so I need your OK.* |
| B16 | **Medium** | `views/index.ejs:1724-1761, 1926` | Admin-edited values are put inside `<script>` with `<%- JSON.stringify(...) %>`. A value containing `</script>` (for example in a FamilyClub description or a notice image URL) breaks out of the script and runs HTML/JS. Only an admin can set these fields, but combined with B05 that is a real defacement or XSS path. | Set a FamilyClub `modalDescription` to `</script><script>alert(1)</script>`. | Escape `<` as `<` in the JSON (small helper). No visual change. |
| B17 | **Medium** | `views/index.ejs:431, 896, 1285-1309`; `index.ejs:1113` | Admin-entered URLs (`rsvpLink`, social URLs, FamilyClub `link`) are printed into `href` without a scheme check, so `javascript:` URLs would run. `target="_blank"` links have no `rel="noopener"` (lines 896, 1285-1309). | Set `rsvpLink` to `javascript:alert(1)`. | Allow only `http(s):`/`mailto:` URLs; add `rel="noopener noreferrer"`. |
| B18 | **Medium** | `server.js:351-363` | When SMTP fails, the contact message **is already saved** (good), but the user gets a 500 "Failed to send message" and will likely resubmit, creating duplicates. | Configure a wrong app password and submit the form. | Return 200 once the database save succeeds and log the email failure. The admin still sees the message in the Inbox. |
| B19 | **Medium** | `server.js:17`, `notifier.js:4` | Two `PrismaClient` instances means two connection pools against Neon's connection limit. There's no `$disconnect` on SIGTERM. The pooled Neon URL in `.env` has no `pgbouncer=true` (Prisma needs it with PgBouncer transaction mode, or prepared-statement errors can appear). | Read the code and `.env` (the URL contains `pooler`). | Share one client module; add a SIGTERM handler. Adding `?pgbouncer=true` and a `directUrl` is a **schema/env change**, so Q5. |
| B20 | **Low** | `init-db.js` (whole file), `package.json` `start` | `init-db.js` only acts on `file:` (SQLite) URLs. On Postgres it does nothing, so it is harmless, but `FORCE_DB_RESET=true` with a SQLite URL would **overwrite the live database**. No code path wipes, reseeds or drops anything on Postgres. Nothing runs `prisma db push` on start (good). | Read the code. | Leave it, or remove it from `start` later (Q7). Cleanup only. |
| B21 | **Low** | `server.js:136-138` | `email: { not: null, not: "" }`: a duplicate key, so the first `not` is silently dropped. It works by accident because `<> ''` also excludes NULL. `notifier.js:22` only filters `not: null`, so empty-string emails slip through. | Read the code. | Use `AND: [{ email: { not: null } }, { email: { not: '' } }]` in both places. |
| B22 | **Low** | `server.js:14-17` (from `@adminjs/express/lib/buildRouter.js:14`), `server.js:425` | `admin.initialize()` and `start()` have no `.catch`. A failure in production bundling or startup becomes an unhandled rejection with an unclear crash. | Read the code. | `start().catch(err => { console.error(err); process.exit(1); })`; add a `process.on('unhandledRejection')` logger. |
| B23 | **Low** | `views/index.ejs:256-261` | Stray `</div>` in the hero section (the overlay sits outside the background wrapper and one closing tag has no opening one). Browsers ignore it today. `ClubInfo.heroBackgroundImageUrl` is **never used**; the hero image is hard-coded (line 257). | View source / admin edit has no effect. | Remove the stray tag; use `clubInfo.heroBackgroundImageUrl` with the current image as fallback (no visual change unless the admin sets it). |
| B24 | **Low** | `views/index.ejs:580-640` | Gallery: only the first 3 `GalleryCard` rows are shown, and `themeColor`/`flipDirection` are ignored (the colours and flips are fixed by position). The admin can set values that do nothing. | Change `themeColor` on a card: no change. | Either honour the fields or hide them in the admin (Q4). |
| B25 | **Low** | `views/index.ejs:791-966` | Family clubs: `logoUrl` and `isActive` are ignored (logos are hard-coded), and if a row is missing the page shows literal placeholders `[INT2_ID]` / `[INT2_DATE]`. | Delete the `interact2` row. | Use `logoUrl` with the current image as fallback; replace the bracket placeholders with `—`. |
| B26 | **Low** | `views/index.ejs:544` | Only the first testimonial is ever shown. | Add a second testimonial. | Q4: should it rotate, or is one intended? |
| B27 | **Low** | `views/index.ejs:681, 724` | An executive officer only appears if they are **also** marked `isBoardMember`. Ticking only "Executive Officer" hides the person completely from the Board section. | Create a member with `isExecutiveOfficer=true`, `isBoardMember=false`. | Filter executives on `isExecutiveOfficer` alone. |
| B28 | **Low** | `views/index.ejs:1535` | The counter uses `parseInt`, so a stat value like `25,000` shows **25**, and `1.2k` shows 1. | Set a Stat value to `25,000` (once B06 is fixed). | Strip non-digits before parsing. |
| B29 | **Low** | `views/index.ejs:1589-1598` | Pressing Escape hides `club-modal` by adding `hidden` directly, skipping `closeClubModal()`, and it also kills the welcome popup without resetting its state. It works, but it isn't consistent. Duplicate mobile-link click listeners (lines 1438 and 1462). | Read the code. | Route Escape through the matching close functions; remove the duplicate listener. |
| B30 | **Low** | `views/index.ejs:485` | Project cards say "Read **event** details". | Hover over a project card. | "Read project details" (text change only, so I need your OK). |
| B31 | **Low** | `server.js:369-412` | `GET /` runs 9 queries one after another (4.7 s locally against Neon). | Measured. | `Promise.all` (no behaviour change). |
| B32 | **Low** | `server.js` (whole) | No security headers (`X-Powered-By` is exposed; no CSP, `X-Frame-Options` or similar). No CORS is configured, which is correct here. | `curl -I /`. | `app.disable('x-powered-by')` plus a few headers set by hand (no helmet needed). CSP would need care because of the Tailwind CDN and Google Translate. |

### Secrets and personal data in the repo (values not printed)

| File | Line / location | What |
|---|---|---|
| `init.db` | `EmailConfig` table, `appPassword` column | Gmail app password (B01) |
| `init.db` | `Member` table | 22 email addresses, 4 phone numbers |
| `seed_exec.js` | lines 5-8 | 4 members' personal emails and phone numbers, hard-coded |
| `server.js` | 297, 308, 312 | Default admin password and cookie secret (placeholders, but used as real fallbacks: B05) |

`.env` is correctly git-ignored and was never committed.

### Personal data on the public page (question, not a bug yet)

`views/index.ejs:699-704, 742-747` publishes board members' **email and phone as `mailto:`/`tel:` links** (4 phone numbers today). The Members modal (1632-1673) lists **every** member's name and photo, but no contact details. This may be intended (Q2).

## Dead code (nothing imports these, so they're safe to remove later; not deleted)

Nothing in `server.js`, `notifier.js`, `init-db.js`, `components/` or `views/` imports or reads any of these:

- `make_dynamic.js`, `make_dynamic_v2.js`, `make_dynamic_v3.js`, `make_dynamic_v4.js`, `make_dynamic_clubinfo.js`, `make_dynamic_events.js`, `make_dynamic_hands.js`, `make_dynamic_hero_bg.js`, `make_dynamic_notices.js`, `make_responsive.js`: one-off scripts that rewrote the static HTML into EJS
- `index - Copy - Copy.html`: the original static page, only read by the scripts above and by `extract_members.js`
- `extract_members.js`: one-off importer; **runs `member.deleteMany({})`**, so it would wipe all members if anyone ran it now
- `init.db` (see B01) and the untracked `dev.db`, `prisma/dev.db`: old SQLite files
- `scratch/` is git-ignored (local only)

The `seed*.js` files are one-off too. `seed_exec.js` updates hard-coded IDs 5/7/8/9. Running any seed against the live database creates duplicates.

## Questions for me

1. **Q1:** Are `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `COOKIE_PASSWORD` set on Render? If any are missing, the live admin accepts `admin@example.com` / `password123` right now (B05).
2. **Q2:** Is it intended that board members' phone numbers and emails are public on the homepage?
3. **Q3:** Should an event stay in "Upcoming" for the rest of its day (Nepal time), or vanish at its start time?
4. **Q4:** For Stat icons and colours, GalleryCard theme and flip, FamilyClub logo, and multiple testimonials: should the site **use** these admin fields (visual change), or should I **hide** the unused fields in the admin?
5. **Q5:** Can I change the Neon connection setup (`?pgbouncer=true` on the pooled URL plus a `directUrl` in the schema)? This needs a schema edit and a new Render env var.
6. **Q6:** Can I add `connect-pg-simple` for a persistent session store? It's a new dependency and creates a `session` table.
7. **Q7:** Should event emails go out on edits as well (for example a date change), or only on creation (current intent)?
8. **Q8:** Which test email address should I use in Phase 2? Until you answer, all email is stubbed with Nodemailer's `jsonTransport`.
9. **Q9:** OK to purge `init.db` from git history and force-push? (Rotating the Gmail password is needed either way.)

## Improvements (not bugs)

- Run bulk and event emails as a background job with progress, instead of inside the request.
- Encrypt `EmailConfig.appPassword` at rest, or move it to an env var only.
- Support more than one admin user, with hashed passwords.
- Mark a contact message as read automatically when it's opened; add a "mark all read" action.
- Image upload (Cloudinary) instead of pasting URLs.
- Compile Tailwind at build time instead of loading the CDN script; this also stops the console-warning override at the top of `index.ejs`.
- Add `alt` text that describes the image (many images use generic text like "Hero Background").
- Remove the dead scripts listed above.
- Add a `render.yaml` so the build and start commands are in version control.

## Status

| ID | Status | Commit |
|---|---|---|
| all | open: waiting for approval to start Phase 2 | — |
