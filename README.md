# LinkedIn Profile Service

Hono + TypeScript, clean-architecture layering.
Fetches LinkedIn profile screens through the current web client's SDUI endpoint and
parses the React Server Components stream it returns.

## flagship-web (how the data is fetched)

Inspecting the network calls in Chrome DevTools shows that a user's profile data is served by
LinkedIn's current web client, **flagship-web**. It is not a normal JSON API: the client uses
**server-driven UI (SDUI)**, where the server decides the front-end layout itself and streams
it back as a React Server Components ("flight") stream (`content-type: text/x-component`)
rather than a structured data model.

So what comes back is the rendered page, not clean data — content strings arrive interleaved
with CSS classes, component references, and layout placeholders. There are no field names like
`title` or `company`; meaning has to be recovered from position and shape. That is what the
`/api/v1/sdui` endpoints below do.

## Endpoints

All under `/api/v1/sdui`.

### `GET /sections`

The 13 known screens with their `screenId` / `pageKey` / `path`. `confirmed: true` means
the pair was captured from DevTools; `false` means it was inferred from the naming pattern
and may be wrong.

### `POST /screen`

```json
{ "handle": "lokesh-mekala-648a761a5", "section": "experience" }
```

| field | |
|---|---|
| `url` **or** `handle` | full `linkedin.com/in/...` URL or the bare handle |
| `section` | defaults to `profile`; any key from `GET /sections` |
| `vieweeProfileId` | optional `ACoAA...`; the web client sends it for other people's profiles |
| `includeRows` | `true` adds a row-by-row dump of the flight stream |
| `maxPages` | cap on pager follow-ups, default 10 |

Returns the request that was sent, the response metadata (`pages` counts the requests it
actually took), then:

- `groups[]` — content grouped by the entity card it was rendered inside, each line tagged
  with a role (`dateRange`, `duration`, `location`, `employmentType`, `credential`, `text`).
  This is the structured view; prefer it over `text`.
- `text[]` — the same content flat, in document order.
- `labels[]`, `images[]`, `entities` — aria-labels, largest image renditions, and the urns /
  company ids / position ids seen anywhere in the stream.

Global nav, footer and button copy is filtered out; `stats.chromeFiltered` counts what went.

### `POST /profile`

Fans out over the detail screens — one request per section, spaced 800ms apart — because a
single screen only ever carries one section.

```json
{ "handle": "lokesh-mekala-648a761a5", "sections": ["experience", "education"] }
```

`sections` defaults to the five confirmed screens. A section that fails does not abort the
rest; it lands in `failed[]` with its reason.

`skills` comes back flattened: `groups` is empty and `items` holds the plain list of skill
names, since a skill is a single value and gains nothing from a container tree.

### `POST /screen/raw`

Same body; returns the untouched flight stream as `text/plain` with metadata in
`X-Sdui-Status` / `X-Sdui-Content-Type` / `X-Sdui-Bytes`. Capture the raw stream once, then
iterate on the parser offline instead of spending more requests:

```bash
curl -X POST localhost:3000/api/v1/sdui/screen/raw -H 'content-type: application/json' \
     -d '{"handle":"...","section":"skills"}' -o dump.txt
```

## Known behaviour

- The main `profile` screen returns **only the top card** with data. Every section below it
  is a skeleton with a `visibilityTriggers → onComponentAppear → asyncContent` trigger that
  fires on scroll, so use `details/<section>` screens for real content, or `POST /profile`
  to fan out over them.
- Only `<section aria-label="Primary content">` is extracted. The sticky header (the
  viewer's own name and headline) sits in `renderedToolbar`, and the "More profiles for you"
  rail — other members and their photos — in `<aside aria-label="Aside">`; both sit outside
  that region and would otherwise repeat in every section. Pagination responses carry no
  such wrapper, so the region gate only applies when the screen declares one.
- Content has no field names — it is positional. `sduiExtract.ts` recovers meaning two ways:
  entity boundaries from the markup (`entity-collection-item*` componentkeys, `li` elements)
  become `groups`, and each line is classified by shape (a `Mon YYYY - Present` string is a
  `dateRange`, `Internship` is an `employmentType`, and so on).
- Detail screens **paginate**, through a different endpoint:
  `POST /flagship-web/rsc-action/actions/pagination?sduiid=<pagerId>`. The screen response
  carries a `nextPageRequest`, and every pagination response returns the request for the
  page after it — so pages chain and `start` is never computed by hand. `SduiProbe` follows
  that chain automatically (`maxPages`, default 10), which is what makes `skills` return
  anything at all: its first screen response is placeholders only.
- **A screen's stream also carries the global nav shell, and that shell embeds the viewer's
  main feed pager** (`com.linkedin.sdui.pagers.feed.mainFeed`). Following it walks the feed
  — other people's posts, megabytes of them. Each screen therefore declares a `pagerPrefix`
  and only pagers in that namespace are followed; `profile` declares `null` and never pages.
- An expired session does **not** produce a 403 or a redirect here. SDUI answers `200` with
  an empty `text/plain` body, which `sduiClient.ts` turns into a named error.

## Voyager (legacy fallback)

The older `voyager-web` API still answers for profile data, so it's kept as a second,
independent path under `/api/v1/voyager`. It reuses the **same session** as flagship-web
(`LINKEDIN_COOKIE` / `LINKEDIN_CSRF_TOKEN`) — no extra config beyond the query ids below.
Unlike SDUI, Voyager returns a `normalized+json` graph (`included[]` records referenced by
urn), so extraction is by field/urn rather than positional.

### `POST /profile`

```json
{ "handle": "lokesh-mekala-648a761a5" }
```

`url` **or** `handle` in the body. The top card is always fetched first (it carries the
`authorProfileId` every other section is keyed on), then the module fans out one request per
selected section. A section that throws lands in `failed[]` with its reason; the rest still
return. `skills` pages through all `SKILLS_VIEW_DETAILS` pages.

#### `?projection=` — pick the sections

A `projection` query param selects which sections come back. Values are fixed:
`profile`, `experience`, `skills`, `certificates`, `education`, `projects` (repeat the param
or comma-separate). **Omit it to get everything.** An unknown value is a `400`.

| value | returns |
|---|---|
| `profile` | identity (name, headline, picture, `authorProfileId`) + the about summary |
| `experience` | `experiences[]` |
| `skills` | `skills` (`totalCount` + list) |
| `certificates` | `certifications[]` |
| `education` | `education[]` |
| `projects` | `projects[]` |

```
POST /api/v1/voyager/profile?projection=experience,skills
POST /api/v1/voyager/profile?projection=profile          # only identity + about
POST /api/v1/voyager/profile                              # all sections
```

The same `?projection=` param works on **`POST /api/v1/sdui/profile`** (`certificates` maps
to the SDUI `certifications` screen); there it takes precedence over the `sections` body
field.

### queryIds rotate

Every Voyager section is keyed on a `queryId` (or the top card's `decorationId`) — a hash of
the exact GraphQL query the web client shipped. **These change whenever LinkedIn redeploys
the web client**, and a stale one comes back as a `400` ("recapture the queryId" error). The
current values live in `voyagerQueryIds` in `config/linkedin.config.ts` and each can be
overridden without a code change via `LINKEDIN_VOYAGER_QID_*` env vars (recapture from
DevTools → the `graphql`/`dash` request → its `queryId=` / `decorationId=` param). This
fragility is exactly why the SDUI module exists; Voyager is the comparison/fallback path.

## API documentation

**Base URL:** `http://localhost:3000` (the port is `PORT` in the env file). Everything is
mounted under `/api`, which also carries CORS, gzip, security headers, and rate limiting.

**Authentication:** there is no per-request auth. The service authenticates to LinkedIn on
the server with the `LINKEDIN_COOKIE` / `LINKEDIN_CSRF_TOKEN` session from the env file, so a
caller just hits the endpoint — no token or header is passed in. (See [Setup](#setup).)

**Content type:** send `Content-Type: application/json` on every `POST`; `url` **or** `handle`
is required in the body.

**Response envelope:** success is `{ "success": true, ... }`; failure is
`{ "success": false, "error": "<name>", "message": "<detail>", "code"?: "<pg-code>" }`.

### Endpoints at a glance

| Method | Path | Purpose | Body | Query |
|---|---|---|---|---|
| `GET` | `/api/v1/sdui/sections` | List the known SDUI screens | — | — |
| `POST` | `/api/v1/sdui/screen` | One screen, parsed (`groups`, `text`, `images`, …) | `url\|handle`, `section?`, `vieweeProfileId?`, `includeRows?`, `maxPages?` | — |
| `POST` | `/api/v1/sdui/screen/raw` | The untouched RSC flight stream | same as `/screen` | — |
| `POST` | `/api/v1/sdui/profile` | Fan out over SDUI detail screens | `url\|handle`, `sections?`, `vieweeProfileId?`, `maxPages?` | `projection` |
| `POST` | `/api/v1/voyager/profile` | Profile via the legacy Voyager API | `url\|handle` | `projection` |

`projection` (SDUI `/profile` and Voyager `/profile`): comma-separated subset of `profile`,
`experience`, `skills`, `certificates`, `education`, `projects`; omit for all. See
[`?projection=`](#projection--pick-the-sections).

### Status codes

| Code | Meaning | Typical cause |
|---|---|---|
| `200` | OK | Success. A partial fetch still returns `200` with a `failed[]` list. |
| `400` | Bad Request | Missing `url`/`handle`, invalid `projection` value, or malformed JSON. |
| `404` | Not Found | Profile or screen not found, or an unknown route. |
| `429` | Too Many Requests | Rate limit: 100 requests / 15 min per IP. |
| `500` | Server Error | Expired/rejected LinkedIn session (refresh the cookies), a stale Voyager `queryId`, or an empty SDUI body — the `message` says which. |

### Example

```bash
curl -s -X POST localhost:3000/api/v1/voyager/profile?projection=profile,experience \
     -H 'content-type: application/json' \
     -d '{"handle":"lokesh-mekala-648a761a5"}'
```

```jsonc
{
  "success": true,
  "profile": {
    "firstName": "Lokesh", "lastName": "Mekala",
    "headline": "Software Engineer | ...",
    "publicIdentifier": "lokesh-mekala-648a761a5",
    "url": "https://www.linkedin.com/in/lokesh-mekala-648a761a5/",
    "authorProfileId": "ACoAA...",
    "profilePicture": "https://media.licdn.com/...",
    "about": "Software Engineering Graduate ...",
    "experiences": [
      { "title": "Software Engineer", "subtitle": null,
        "duration": "Nov 2024 - Present · 1 yr 10 mos",
        "description": "Architected ...", "skills": [], "image": null, "certificates": [] }
    ],
    "failed": []
  }
}
```

An error looks like:

```json
{ "success": false, "error": "ValidationError", "message": "Either url or handle is required" }
```

## Structure

```
app.ts / server.ts            Hono app + bootstrap
config/                       env config, rate limit, LinkedIn endpoints + SDUI screen map
src/
  domain/       interfaces/ISduiProbe.ts, IVoyagerProfile.ts
  application/  dtos/ services/ validators/
  infrastructure/
    database/   pg pool + BaseDatabase (unused today; kept for persistence)
    linkedin/sdui/     sduiClient (request), flightParser (RSC stream), sduiExtract (content)
    linkedin/voyager/  voyagerClient (request), voyagerExtract (content), VoyagerProfile (fan-out)
  presentation/ controllers/ middlewares/ routes/
  shared/       errors/ types/ utils/
```

Dependencies point inward: `presentation → infrastructure → application → domain`.
Enforced by `import/no-restricted-paths` in `.eslintrc.json`.

Fetching sits behind `ISduiProbe`, so a licensed data provider can replace the SDUI
implementation without touching the service, controller or route.

## LinkedIn configuration

URLs live in `config/linkedin.config.ts` and read their values from the env file;
`assertLinkedInConfig()` fails startup if one is missing. The SDUI screen map
(`sduiScreens`) is structural, not secret, so it lives in the config file itself.

`LINKEDIN_COOKIE` (`li_at=<...>; JSESSIONID="ajax:<...>"`) and `LINKEDIN_CSRF_TOKEN`
(which must equal the `JSESSIONID` value) come from an authenticated session.

## Setup

```bash
npm install
cp .env.sample .env.dev            # fill in the LinkedIn session values
npm run dev
```

Fill `LINKEDIN_COOKIE` and `LINKEDIN_CSRF_TOKEN` in `.env.dev` from an authenticated browser
session. Open a logged-in LinkedIn tab, then DevTools (right-click → Inspect) → Application →
Cookies → `https://www.linkedin.com`, and copy the `li_at` and `JSESSIONID` values:

- `LINKEDIN_COOKIE` = `li_at=<...>; JSESSIONID="ajax:<...>"`
- `LINKEDIN_CSRF_TOKEN` = the `JSESSIONID` value (`ajax:<...>`)

Both are mandatory — every LinkedIn request fails without them.

Postgres is optional — the server logs a warning and carries on if it is unreachable,
since nothing served today reads from it.

`npm run validate` runs type-check + lint.

## Additional approach

Everything above is **reverse-engineered**: the LinkedIn web APIs were studied in DevTools and
the data scraped out of their responses. That works, but it carries real limitations.

### Limitations of the scraping approach

- It depends entirely on the cookies of a **logged-in account** (`li_at` / `JSESSIONID`).
- Login **cannot be automated** — it needs a human to clear PIN / CAPTCHA / 2FA, and the
  session expires and must be refreshed by hand.
- flagship-web returns **streamed render data**, so field labels/keys are unavailable and the
  content has to be recovered positionally (this is the whole reason `sduiExtract.ts` exists).
- It is subject to throttling and is **against LinkedIn's Terms of Service**; it is fine for
  an assessment, not for production.

### The official alternative: OAuth 2.0

For anything production-grade, the supported path is LinkedIn's **OAuth 2.0** APIs. It
requires **registering an application** with LinkedIn; once that app is approved, LinkedIn
grants access to a set of official APIs that return **structured data** (real fields, no
scraping). Registration yields a `client_id` and `client_secret`, and the 3-legged flow
issues a `refresh_token`, which is exchanged for a short-lived `access_token` used as a
`Bearer` token on every API call.

The engineering work then shifts from *parsing* to *managing credentials and tokens*: store
the secrets securely, cache the access token, and refresh it before it expires.

```mermaid
sequenceDiagram
    participant C as Caller / API route
    participant S as Token service (singleton)
    participant R as Redis (cache)
    participant DB as Secrets DB
    participant LI as LinkedIn OAuth

    C->>S: getAccessToken(appId)
    S->>R: GET access_token
    alt cache hit (not expired)
        R-->>S: access_token
    else miss or expired
        S->>DB: load client_id, client_secret, refresh_token
        S->>LI: POST /oauth/v2/accessToken (grant=refresh_token)
        LI-->>S: access_token + expires_in
        S->>DB: update token + expires_at
        S->>R: SET access_token (TTL = expires_in)
    end
    S-->>C: access_token
    C->>LI: GET /v2/... (structured API) with Bearer token
```

### Storing the secrets

A small two-table schema keeps registered apps and their secrets — generic enough to hold any
integration's credentials, not just LinkedIn's:

```
applications
  app_id       PK
  app_name
  app_key            -- client_id
  app_value          -- app-level config / metadata
  created_by
  created_at

application_secrets
  app_sec_id   PK
  app_id       FK -> applications.app_id
  secret_key         -- 'client_secret' | 'refresh_token' | 'access_token'
  secret_value       -- encrypted at rest
  expires_at
  created_by
  created_at
```

The `application_secrets` rows are key/value, so `client_secret`, `refresh_token`, and the
cached `access_token` all live in the same table, each with its own `expires_at`.

### Token-refresh service

Wrap this in a **token service** (a singleton, so one instance owns refreshing across the
process):

1. Look up the `access_token` in **Redis** first.
2. On a cache miss or an expired token, load `client_id` / `client_secret` / `refresh_token`
   from the DB, call LinkedIn's token endpoint, and get a fresh `access_token` + `expires_in`.
3. Persist the new token to the DB (updating `expires_at`) and write it back to Redis with a
   TTL matching `expires_in`.

Guard the refresh with a lock (or single-flight) so a burst of concurrent callers triggers one
refresh, not many. Postgres is enough for the schema above; reach for a NoSQL store only if
the credential set grows large or needs a different access pattern.