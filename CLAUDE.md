# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Customers pick a video invitation template, type their own names/dates into it
in a browser editor, pay (Razorpay), and get a rendered MP4 (plus an optional
PDF card). Admins author templates in an in-app editor by placing text/image
blocks over an uploaded source video.

### Relationship to `invitation-video`

This repo is a fork-by-copy of the `invitation-video` codebase (a sibling
directory, not a git remote). The intent is a **second product with the same
backend and the same admin console, but a different customer-facing look, feel
and flow**. Concretely:

- `backend/`, `renderer/`, `ops/`, `.github/`, the Alembic chain and the whole
  data model are meant to stay functionally identical. Port them, don't
  redesign them.
- `frontend/src/pages/admin/*`, `frontend/src/components/admin/*` and
  `frontend/src/store/adminTemplateStore.ts` were an exact replica, and the
  parts of them that still are should stay that way so admin fixes remain
  portable. **The authoring surface is now diverging deliberately** (see
  "Authoring on the canvas" below); everything else — the panels, the timeline,
  the API calls — is untouched replica, so a fix ported from `invitation-video`
  still applies file-for-file outside that surface.
- `frontend/src/remotion/*` is the render contract shared with the worker (see
  "the central invariant" below). Changing it changes the output MP4, not just
  the site's styling — it is **not** part of the customer redesign surface.
- The customer redesign surface is: `frontend/src/pages/*.tsx` (non-admin),
  `frontend/src/components/{layout,common,editor,auth}/*`,
  `frontend/src/App.tsx` routes, `tailwind.config.js`, `src/index.css`,
  `index.html`, `src/lib/site.ts`.

Branding is still `invitation-video`'s ("Bring My Matter", `bringmymatter.com`
in `src/lib/site.ts`, `index.html`, `public/llms.txt`, `public/robots.txt`) and
is a deliberate placeholder until the new identity lands.

### The customer product: the studio

The storefront has been rebuilt and no longer resembles invitation-video's.

**Look** — warm ivory lit from behind by a slow-drifting colour field, in the
register Indian invitations actually use: marigold into kumkum rose into wine,
with gold kept as a hairline rather than a fill, and a modern high-contrast
serif for display. Scoped entirely to one class, `.theme-invite`,
which `PageLayout` puts on the customer tree and nothing else. It works by
re-pointing the same semantic CSS variables the components already use
(`--c-page`, `--c-surface`, `--c-ink`, `--c-edge`…), so pages that were already
tokenised picked it up without being rewritten. The admin console is a
top-level sibling route, never renders inside that subtree, and therefore keeps
invitation-video's light SaaS palette — **that isolation is why admin fixes
stay portable, so never restyle a shared class outside the `.theme-invite`
scope.** Tokens: `lumen.*` (grounds/ink), `aurora.*` (kumkum rose, the primary
accent), `wine.*` (the deep end), `saffron.*` (marigold), `leaf.*` (the
metallic), `font-display` and the `inv-*` component classes.

The palette follows how these palettes are actually built — one primary, one or
two accents, one metallic — not a product gradient. The violet that was here
before read as a SaaS brand rather than a wedding, which is the same reason
`leaf.*` is only ever a hairline or a rule: real gold on a screen is a thin line
catching light, never a yellow block.

The page is meant to feel lit rather than printed, and that comes from three
places, all cheap: `.aurora-field` in `index.css` (three blurred blobs on
different periods, fixed, transform-only, `z-0` under a `z-10` shell);
`--grad-accent`, declared once and used by `.btn-aurora` and
`.inv-gradient-text` so a button, a rule and a glow are the same light; and
hover states that lift and tint their shadow with the accent instead of going
grey. All of it collapses under `prefers-reduced-motion`. There is no grain
layer — a multiply noise texture is what made an earlier version of this theme
read as old paper.

**Type** — Marcellus for display, Jost for everything else, both scoped to the
storefront. `font-sans` resolves through `--font-ui`, which is Inter at `:root`
and Jost on `.theme-invite`, so the admin console keeps invitation-video's Inter
without a second set of utilities; the family is also *applied* on
`.theme-invite`, because `<body>` is that class's ancestor and inherited text
would otherwise resolve the `:root` value. Marcellus ships a single roman: never
ask it for a weight (`.inv-display` is `font-normal`) or an italic — the browser
synthesises both, and the fake oblique was the one thing on the landing page
that did not look drawn. Labels and buttons are sentence case; the letterspaced
caps they used to be shouted every minor label and made short Gujarati and
Devanagari strings harder to read, neither script having a case to shift into.

**Words** — the customer surface uses the vocabulary this market searches in:
*video invitation*, *design*, *customise*, *save the date*, *share on WhatsApp*.
It deliberately does **not** use the film/cinema metaphor an earlier pass was
written in (*film*, *reel*, *now showing*, *final cut*) — nobody looking for a
wedding invitation calls it a film, and those words cost search traffic as well
as recognition. `Filmstrip.tsx` / `FilmTile.tsx` keep their filenames; the
identifiers are internal, the copy inside them is not.

**Flow** — there is no form. `/editor/:slug` is the studio
(`pages/StudioPage.tsx`): the film fills the page and the customer taps the
words *in the frame* to change them. The old side column of inputs is gone on
purpose; the canvas took its width.

- `components/studio/StudioStage.tsx` — the Player, a hit target per on-screen
  text block, and the transport. `blockGeometry.ts` mirrors
  `AnimatedTextBlock`'s placement maths to position them; if that composition's
  positioning changes, this follows.
- Hit targets stay live **while the video plays**, so a line can be tapped the
  moment it is noticed; the tap pauses on that frame and opens the field there,
  rather than jumping to the block's midpoint and moving the frame out from
  under the tap (`selectBlock(block, { keepTime })`). Only *settled* lines get a
  target — `settledBlocksAtTime` waits out `anim_in_duration`/`anim_out_duration`,
  because `blockRect` returns a block's resting position and the entry/exit
  animations translate and scale the text away from it. Where the two animations
  swallow the block's whole life it falls back to the full visible window, or
  the line could never be clicked at all.
- **A line is only ever boxed while it is being edited.** The hit targets draw
  nothing at rest — a permanent outline round every line turns the film, the
  thing being sold, into a form, and it is still there while the customer is
  only watching. Discovery instead comes from a single 2.6s outline when the
  film first settles (`hinting`), plus a hover outline defined as
  `.studio-hit:hover` in `index.css` **under `@media (hover: hover) and
  (pointer: fine)`** — a tap on a phone leaves the element in `:hover`, so as a
  Tailwind `hover:` utility it left a box on the line after the customer had
  finished with it.
- `OnFrameEditor.tsx` is the editing surface, drawn at the block's own position
  **in the block's own typography** — family, size, colour, alignment, tracking
  and weight, read off the same props fed to the Player, so the field cannot
  drift from the text under it. Its fallback chain must match
  `AnimatedTextBlock`'s (down to `sans-serif`) or the two disagree on screen.
  The field carries a scrim chosen from the *opposite* end of the text colour's
  luminance, because a block colour picked for artwork is often unreadable as
  an input. Opening it puts the caret at the **end** of the existing text, not
  a select-all: the first keystroke must not wipe a name the customer only
  wanted to fix a letter of. Its font size floors at 16px because iOS zooms the
  page in on a smaller field and throws the frame off-screen mid-edit.
- **Two customisation modes, and the customer chooses** (`ModeToggle.tsx`,
  rendered by `StudioStage` on the frame's bottom edge rather than under it —
  on a phone the controls below the video are past the fold, and this one
  decides what tapping a line even does). Hidden while playing and while a line
  is open, since the editor's Done button is pinned to the same edge. Switching
  re-arms the `hinting` outline for ~2s, which is how the customer sees *which*
  lines just became editable — the one thing a toggle cannot say in words.
  *Express* ("Just the blanks") is the default: only `{tag}` content is
  editable, and a line with no tags gets no hit target at all — it belongs to
  the design. *Advanced* ("Every word") makes every line a single whole-line
  field, tags included. Switching to advanced **must seed every block with the
  words it currently shows**, or the render arrives with the one line the
  customer touched filled in and the rest blank; switching back drops the
  whole-line overrides **in the draft, not in the editor** — express simply
  stops rendering them (`useFilmPreview` gates on the mode), so switching back
  finds them intact. Re-entering advanced seeds only lines that have never been
  rewritten, so tag values typed in express flow into untouched lines while a
  line the customer replaced by hand keeps their words. Tab-stepping walks only
  what the current mode allows.
- **Everything a customer changes is saved, in either mode**: tag values,
  whole-line overrides, rich-text ranges, the mode itself and the per-word
  spelling picks. `block_overrides` used to be written only while in advanced,
  so rewriting lines and switching back to the blanks lost them on the next
  save; and `translitChoices` was missing from the autosave's dependencies, so
  choosing a spelling and refreshing lost it whenever nothing else had changed.
  Saved picks are applied on **both** transliteration paths — tags and
  rewritten lines — or a choice survives on one and not the other.
- Two shapes within express: a block that is only one tag edits inline; a block
  mixing static text with tags gets one labelled on-frame field per tag.
- The **admin** preview substitutes a tag with `{tag}` — braces and all — so a
  placeholder is distinguishable from finished copy on the frame. Substituting
  the bare name drew `bride_name` as if it were the words themselves.
- Regional films keep the Latin the customer typed in the field while the frame
  behind shows the converted script, with Google Input Tools' per-word
  alternatives docked under it. **The strip follows whatever is being edited**:
  in express that is the focused tag, in advanced it is every word of the line,
  because a whole-line override makes the designer's words the customer's too —
  "tanu {weds} manu" offered alternatives for `weds` alone until the block-level
  candidates were wired through, which is no use when the names either side are
  the ones that come out misspelled. The same contract holds for a whole-line
  override: it is **seeded and edited in Latin** (`resolveBlockText(b,
  fieldValues)`), never from `effectiveValues`, which hold the conversion — that
  put Gujarati into a field whose entire purpose is to hold what was typed while
  the frame behind shows the script. A pick from that list is saved with the draft
  (`translit_choices`, migration 035) **as the chosen word, never as its index
  in the list** — the candidates are refetched on every visit and their order is
  not guaranteed, so a stored index quietly restores a different spelling. On
  reload the saved pick outranks both the default and the admin's
  `transliteration_overrides`: it is the one choice the customer made by hand.
- `StudioActions.tsx` sits directly under the video: `MusicPicker.tsx` and a
  WhatsApp button (icon-only under `sm` — with its label it wrapped to a second
  row that collided with the pinned order bar).
- `MusicPicker.tsx` draws the song as a waveform (peaks decoded once per file
  via `decodeAudioData`, falling back to a plain bar if the browser can play but
  not analyse the format) with the used part as a draggable window and a play
  button that previews **exactly that part**. The window's width *is* the
  invitation's length, so the old "you cannot start after here" rule needs no
  explaining — the window cannot be dragged off the end, and the clamp-and-warn
  state is gone. A song shorter than the invitation is no longer rejected: it is
  accepted and the silent tail is stated, since rejecting left the customer
  holding a song they liked and no way forward. Its empty state is a single
  button-sized row, not a drop panel — the panel cost ~150px above the fold and
  pushed the order button off a laptop screen for a control most customers never
  touch. `.studio-scroll-safe` gives it `scroll-margin-bottom` so a browser
  scroll-into-view does not park it under the pinned bar. Those are the two things a customer reaches for while looking
  at their invitation, so they are buttons and not tabs. `ExtrasPanel.tsx` keeps
  only photos and venue and is reached through "More", which is rendered only
  for templates that have either.
- **The share link is a published row, not a snapshot** (`api/shares.ts` +
  `backend/app/api/shares.py`). It has to be: the recipient is on another device
  with no account, so neither the guest draft in localStorage nor the per-user
  server draft reaches them; and the sender keeps editing after sending, so a
  link encoding the words at the moment Share was tapped goes stale in their
  hand. `?preview=1&s=<id>` is read publicly — the id *is* the read capability,
  as with render previews — while every write needs the `edit_token` returned
  once at creation and kept in the sender's `localStorage`, or anyone the link
  was forwarded to could rewrite the invitation under the sender's URL. The row
  is created on the first share, never as you type (nothing reaches a public URL
  until the customer asks), and later edits rewrite it debounced.
  `/editor/:slug` is deliberately outside `ProtectedRoute` so the link opens with
  no login. A share id wins over any local draft, and a dead id falls back to
  the plain template rather than an error page.
- The customer's own track is uploaded **against the share**, not the account:
  the customer who most needs to send a preview for approval is precisely the
  one who has not signed up yet, so `/api/shares/{id}/music` takes a guest
  upload gated on the edit token, size- and duration-checked, one track per
  share. `useFilmPreview` prefers a local pick and otherwise plays
  `sharedMusic`, so the recipient hears the sender's music rather than the
  template's stock audio.
- `ExtrasPanel.tsx` (photos/venue) is collapsed by default,
  `CheckoutSheet.tsx` replaces the confirm dialog, `Filmstrip.tsx` switches
  films and carries the typed words across via the store's prefill.
- `useFilmPreview.ts` holds the preview brain lifted from the old
  `PreviewPlayer` — video token refresh, font loading, transliteration of
  static block content and the `format_ranges` remap. It builds the same
  `inputProps` shape the worker builds. Change it only in step with the worker.

Behaviours that look like bugs and are not:

- **nothing seeks on arrival.** Both the studio and a shared preview open on
  frame 0. The studio used to park on the first line so the canvas had something
  to tap immediately, but landing mid-video reads as a half-loaded player — the
  invitation appears to have already started. Discovery is the `hinting` outline
  instead, which now waits for the first line to actually appear rather than
  running on a timer from load, since at frame 0 there is usually nothing to
  outline;
- a seek on a paused Remotion Player emits `seeked`, not `frameupdate` — the
  stage listens for both or the playhead state never moves;
- the transport's scrub bar leaves a press that lands on a line mark ambiguous
  and only resolves it on movement: past ~6px it takes the pointer capture and
  becomes a scrub, and suppresses the mark's click. Capturing at pointerdown
  retargets the click at the bar so the mark never fires, but *not* capturing
  killed every drag that began near the head of the bar — where the marks
  cluster, since films routinely open with two or three lines in the first
  seconds;
- the scrub bar sets `touch-action: none`, or the browser claims a horizontal
  drag as a page pan and cancels the gesture mid-scrub;
- scrub moves are collapsed to one `seekTo` per animation frame, and the
  progress fill is a `scaleX` transform rather than a percentage width — a
  width relayouts the bar and every mark in it on each of the 30 frame updates
  a second that playback produces;
- the transport draws one mark per distinct start time, since lines that share
  a moment stacked on the same pixel and swallowed each other's clicks;
- the on-frame editor's controls are pinned to an edge of the frame rather than
  under the field, where they covered the next line's hit target and moved
  about as the selection changed — **and they dock at the opposite end from the
  line being edited** (`dockTop`), because a phone's frame is short enough that
  a line low in it collides with a strip at the foot. The spelling list's open
  direction follows the dock, or it falls outside the frame;
- `--stage-h` (index.css) caps the film's height per breakpoint so the
  transport and the render button stay above the fold.
- the shared preview (`?preview=1`, `interactive={false}`) starts at frame 0 and
  draws no hit targets, hint or underline. Only the studio parks on the first
  line — a link someone was *sent to watch* that opens a few seconds in reads as
  a half-loaded video;
- the spelling alternatives open **upward** (`TranslitWord placement="up"`) and
  their row is `z-50` against the controls' `z-40`. The chips sit at the foot of
  the frame, so a downward list lands on Prev/Done/Next — and, being an earlier
  sibling in the same stacking context, was painted behind them. The default
  stays "down" because the admin panel is the other caller.

The customer surface is designed phone-first and every change to it should be
checked at 390px before 1440px. What that costs elsewhere, so it is not
undone by accident: the landing hero reorders on a phone (the grid children use
`order-*` via a `contents`/`lg:block` wrapper) so the film sits between the
headline and the copy instead of a screen below it; the watch hint rides inside
the pinned order bar rather than taking a row above it; the scrub bar is 44px
tall so the line marks inside it are thumb-sized, with a 10px dot inside a
36×44 target; and the pinned bar pads with `env(safe-area-inset-bottom)`.

**Image blocks are gone from the product.** Nothing in `backend/app/workers`
reads `image_blocks`, so a customer's uploaded photo never reached the MP4 —
the feature was always dead. The UI has been removed on both sides: the
customer's Photos tab and its upload path, and the admin's panel, canvas
overlay, timeline lane and preview rendering (the admin preview still *drew*
them, which is the same false promise pointed at the author). The model, API
and migrations are deliberately left in place: dropping the table is an
irreversible migration against something the render contract still declares,
and the misleading part was the UI.

### Authoring on the canvas (admin, diverging on purpose)

The template editor is moving from "press Add, then drag the block into place"
towards direct manipulation on the frame, the way Canva and the Reels/CapCut
text tools work. Landed so far:

- **Double-click bare frame to add text there** — no mode to arm, the way the
  design tools this follows behave. A double-click that lands on an existing
  block opens *that* block for editing instead, because the overlay takes the
  event first.
- **Click the frame to place text.** "Add text on the video" arms placing mode
  (`placingText` in the admin store); the next click on the canvas becomes the
  block's normalised `position_x/y`, at the current playhead. Esc cancels, and
  the cursor is a crosshair meanwhile. The old "Add Block at Ns" button stays
  for the keyboard path and for frames that are awkward to click precisely.
  While placing, the block overlays set `pointer-events: none`. They sit above
  the frame and stop propagation to own their drags, so without this an armed
  click that landed on an existing block was swallowed — and on most templates
  the blocks cover exactly the part of the frame you want to click.
- **Type on the block.** A new block opens in edit mode, and any block can be
  reopened with a double-click (`editingBlockId`). The field is drawn over the
  block in the block's own size, family, colour and alignment — the same idea
  as the customer studio's `OnFrameEditor`, so what is typed looks like what
  the frame will show. Enter commits, Shift+Enter is a newline, Esc abandons.
- **There is no permanent side panel.** The frame is the editing surface; a
  420px column beside it was width the canvas wanted. Everything set once per
  template (category, colour, font, price, watermark, SEO, PDF snapshots) and
  the per-block long tail (`TextBlockPanel`) live in a **settings drawer** behind
  the gear in the top bar — closed by default, overlaid rather than displacing,
  so the frame is the same size open or closed. The bar keeps only back, name,
  + Text, Import AE, Save, undo/redo, published.
- **A 9:16 frame is height-bound, not width-bound.** Removing the panel gave the
  canvas no extra pixels — a portrait frame cannot use the freed width without
  exceeding the available height, so it became gutter. Anything meant to enlarge
  the frame has to reclaim *vertical* space (which is what moving the settings
  and the PDF row out of the header does). The frame's aspect ratio comes from
  `template.width/height`; it was hardcoded `9/16`, so landscape templates were
  authored inside a portrait box with the composition letterboxed inside it.
- **The selected block's controls are on the block** (`BlockToolbar.tsx`):
  colour, size, font, weight, alignment, and the entry and exit animations.
  These are what you reach for while looking at the frame, so the loop is "see
  it, change it, see it" rather than crossing to a panel to judge each change.
  Deliberately *not* there: timing, per-tag config (labels, placeholders,
  limits), transliteration overrides and bulk actions — set once, read rarely,
  and a floating strip is a poor place to fill in a form. Those stay in the
  panel. `blockOptions.ts` holds the option lists both surfaces read, so the
  two cannot drift into offering different animations.
- **Tags are read from the words, never configured.** `extractTags` parses
  `{braces}` out of block content, so "This is {place} where we meet" already
  means one fillable tag and the rest fixed. The editor shows the detected tags
  live while typing, so the admin can see what they just made customer-editable.
  `tag_config` remains optional metadata (label, placeholder, limits) — it does
  not define which tags exist.

Neither `placingText` nor `editingBlockId` is part of the template, and zundo's
`partialize` keeps undo history to `template` alone, so neither pollutes undo.

### The funnel (admin analytics)

`analytics_events` (migration 036) + `backend/app/api/analytics.py` (public
ingest) + `GET /api/admin/analytics/funnel` + `components/admin/FunnelPanel.tsx`.
The pre-existing `/api/admin/analytics` is untouched — it answers "what sold";
this answers "why the rest didn't".

- **Distinct visitors, never events.** Someone who replays a preview five times
  is one person deciding; counting replays would make the most indecisive
  designs look like the best. A visitor is their user id where there is one, so
  browsing signed-out and then signing in is not two people.
- **Ingest is public** because most of the funnel happens before anyone has an
  account — which is the part worth measuring. It is bounded by a fixed event
  vocabulary (unknown names are dropped, not stored), a batch cap, and a body
  that carries no free text.
- **Nothing personal is stored**: a verb, a template, a timestamp, a visitor
  token. No typed content, no names, no IP. `anon_id` is a random localStorage
  id whose only job is to make one visitor count once. It is still a tracking
  identifier, so it belongs in the privacy policy before this ships.
- `preview_10s` is measured as **wall-clock seconds actually watched**,
  accumulated across pauses — not from the playhead, because scrubbing to 0:10
  is not watching ten seconds.
- The two drop-off columns are **set differences per template**, not
  subtractions of two totals: "filled everything in but never opened checkout"
  is about specific people, and different people can make up each total.
- `lib/funnel.ts` is ours; `lib/analytics.ts` is the Google Analytics page-view
  plumbing and is a different thing — don't merge them.

### Divergences from `invitation-video` (deliberate, keep them)

- **`preview_shares` (migration 034) and `backend/app/api/shares.py` are new
  here.** Everything else in `backend/` is meant to stay a port; this one table
  and router are the exception, because the customer flow this product is built
  around — send the invitation for family approval before paying — cannot work
  client-side. Keep them isolated: nothing else reads the table, and the render
  path is untouched, so porting a backend fix from `invitation-video` still
  means copying the file across.

- Compose project names are pinned (`invitation-experience`,
  `prod-worker-experience`) and every published host port is shifted, so both
  products' stacks run on one machine without fighting over containers,
  volumes or ports. Container-internal ports are unchanged.
- Postgres DB `invitation_experience`, S3 bucket `invitation-experience`.
- `S3_PUBLIC_PORT` (new setting) is what `StorageService` puts into
  browser-facing presigned URLs. Without it those URLs would carry MinIO's
  container port 9000 instead of the published 9010 and 404 in the browser.
- `PROD_*` in `.env` and all of `.env.production-worker` are blank on purpose:
  this product has no production stack yet, and `invitation-video`'s
  production data must not be reachable from here.

Everything runs in Docker Compose. There is no test suite and no linter config —
`tsc -b` (via `npm run build`) is the only static check.

## Commands

All day-to-day work goes through `make` (thin wrappers over `docker compose`):

```bash
make up                 # dev stack: postgres, redis, minio, backend, worker, frontend, renderer
make logs-backend       # or logs / logs-worker
make migrate            # alembic upgrade head (inside backend container)
make migration msg="…"  # alembic revision --autogenerate
make seed               # python -m app.seed
make restart-backend    # backend + worker
make shell-backend      # bash inside backend
make clean              # down -v, wipes volumes
```

Ports (host→container): frontend `5273`→5173, backend `8100`→8000, renderer
`3201`→3100, MinIO `9010`→9000 / console `9011`→9001, Postgres `5433`→5432,
Redis `6380`→6379.

Frontend typecheck/build (host, from `frontend/`): `npm run build` (`tsc -b && vite build`).

Two secondary stacks:

- `make up-worker` — `docker-compose.local-worker.yml`, Compose project name
  `prod-worker-experience`, on ports 8101/5274/3200. It runs backend+worker+renderer
  against **production** Postgres/Redis (over Tailscale) and R2, to drain the
  manual render queue from a local machine. It coexists with the dev stack;
  the pinned project name is what keeps the two from recreating each other's
  containers.
- `docker-compose.prod.yml` + `ops/Caddyfile` on the server; deploys are a
  manually-triggered GitHub Actions run (`.github/workflows/deploy.yml`).
  See `DEPLOY.md` (stale in one place: SMS/OTP auth no longer exists).

Alembic revisions are hand-numbered `001`…`033` with an explicit
`down_revision` chain — keep new ones sequential and set `revision`/
`down_revision` by hand even when autogenerating.

## Architecture

Five services, one shared data model:

- **backend** — FastAPI, async SQLAlchemy 2.0 + asyncpg. Routers in
  `backend/app/api/`, all under `/api/*` except `sitemap.py` and
  `seo_render.py`, which are served at the site root on purpose (see Caddy
  below). Auth is JWT bearer via `dependencies.get_current_user` /
  `get_admin_user`; login is Google OAuth or email+password.
- **worker** — Celery (`backend/app/workers/`), one task at a time
  (`worker_concurrency=1`), `task_acks_late` + `reject_on_worker_lost` so a
  killed worker's job is requeued. `render_video_task` is written to be
  re-runnable from scratch.
- **renderer** — a small Express sidecar (`renderer/server.js`) wrapping
  `@remotion/bundler` + `@remotion/renderer`. It bundles **the frontend's**
  `src/remotion/index.ts` (bind-mounted in dev, baked into the image in prod)
  and exposes `POST /render`, `GET /progress/:id`, `GET /download/:id`,
  `POST /invalidate`.
- **frontend** — React 18 + Vite + Tailwind + zustand, route-level `React.lazy`
  in `App.tsx`. `/admin/*` is a top-level sibling route, not inside the
  customer layout.
- **postgres / redis / minio** — MinIO stands in for Cloudflare R2 locally.

### The central invariant: one Remotion composition, two consumers

`frontend/src/remotion/compositions/GenericTemplate.tsx` is rendered both by
`@remotion/player` in the browser editor and by the renderer service on the
server. A change to it changes the customer's preview *and* the final MP4.
The composition is prop-driven (`videoUrl`, `textBlocks`, `tagValues`,
`fontUrls`, `blockOverrides`, watermark placement, music…) — the worker builds
exactly the same `inputProps` shape the editor passes to the Player.

`backend/app/workers/ffmpeg_renderer.py` is a **second, independent
implementation** of that same visual output using ffmpeg `drawtext` filters. It
is the fallback when the renderer service fails, and it also backs preview
renders. Any change to text placement, animation, fonts, or the watermark has
to be made in both places or the fallback silently diverges from the preview.

### Template data model

A template is a source video plus blocks (`backend/app/models/`):

- `Template` — `video_key`, `preview_key`, `thumbnail_key`, dimensions/fps,
  price/discount, watermark placement, `pdf_snapshot_timestamps`, SEO fields.
- `TextBlock` / `ImageBlock` — normalized 0–1 `position_x/y`, `max_width`,
  `font_size_ratio` (so everything scales across resolutions), per-block font,
  in/out animation + direction + duration, `start_time`/`end_time`, plus JSONB
  `tag_config`, `format_ranges`, `transliteration_overrides`.
- Block `content` embeds `{tag}` placeholders (`"Welcome {bride_name}"`). The
  customer fills tags; `RenderJob.field_values` carries them. `block_overrides`
  lets a customer replace a whole block's text, and `block_format_overrides`
  its rich-text ranges.

Hindi/Gujarati blocks are transliterated at render time via Google Input Tools
(`tasks._transliterate_sync`), respecting admin-picked per-word overrides.
Because transliteration changes string length, `format_ranges` are remapped
through a char index map (`_transliterate_block_content` → `_remap_format_ranges`).

### Render flow

1. `POST /api/payments/verify` validates the Razorpay signature, creates a
   `RenderJob`, and always `.delay()`s `render_video_task` — even when
   `SERVER_RENDERING=false`.
2. With `SERVER_RENDERING=false` the job is marked `render_method="manual"`,
   no worker runs on the production host, and the task simply sits in Redis
   until an admin's local-worker stack connects and drains it. Admins can also
   fulfil it by hand from `/admin/renders` ("Renders Awaiting").
3. The task downloads video + fonts + music in parallel, transliterates,
   builds `inputProps`, POSTs to the renderer, polls progress (mapped into the
   job's 30–90% band), downloads the MP4, uploads to S3, optionally generates
   the PDF, and notifies over WhatsApp. On renderer failure it falls back to
   `FFmpegRenderer`.
4. `render_preview_task` renders the admin-facing template preview (540p,
   higher CRF — deliberately not near-lossless) with its own ffmpeg fallback.

`PROD_*` settings enable a split-brain mode for the local-worker stack: a second
`StorageService` instance (`prod_storage_service`) and a dispatch-only
`prod_celery_app` let local dev act on production's queue without the whole app
switching databases.

### Storage URLs — pick the right helper

`storage_service` has three URL methods and they are not interchangeable:

- `internal_presigned_url` — Docker-internal hostname; for service-to-service
  fetches (the renderer pulling the source video/fonts).
- `presigned_url(key, public_host=…)` — browser-facing; `public_host` makes it
  work from a phone on the LAN. Returns the CDN URL instead when
  `CDN_BASE_URL` is set.
- `public_url` — stable, cacheable; in production R2 is bucket-scoped at the
  root, locally MinIO is not, so the bucket name is added only in the fallback.

`Template.video_key` must never reach the browser. Public responses expose
`has_video` and clients fetch playback through `/api/templates/{id}/video-token`,
which prefers the reviewed `preview_key` render. `templateVideo.ts`'s
`hasPreview` flag exists because raw source uploads (18 MB+ for a short clip)
must never be autoplayed as a background loop.

### SEO / bot handling

Caddy (`ops/Caddyfile`) routes `/api/*` and `/sitemap.xml` to the backend,
User-Agent-matched bots on `/editor/*` and `/watch/*` to
`backend/app/api/seo_render.py` (server-rendered link-preview cards), and
everything else to the frontend. Link previews are the site's main distribution
channel, so changes to those routes are user-visible. The Vite dev server
mirrors the `/sitemap.xml` proxy so the URL isn't SPA-shelled locally.

### Frontend gotchas worth knowing

- `vite.config.ts` deliberately does **not** force Remotion or react-moveable
  into named `manualChunks`. Doing so previously dragged the whole 136 kB
  editor bundle into the landing page's entry chunk via a shared helper
  module, defeating `React.lazy`. The long comment there is the reason — don't
  "tidy" it away.
- `chunkSizeWarningLimit: 500` is a real regression alarm, not noise.
- Editor state lives in `store/editorStore.ts` (customer) and
  `store/adminTemplateStore.ts` (admin, with zundo undo/redo).
