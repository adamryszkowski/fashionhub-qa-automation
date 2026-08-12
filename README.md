# FashionHub QA Automation

Automated test suite for the FashionHub demo app, built with [Playwright](https://playwright.dev/) and TypeScript. Covers console-error detection, link/HTTP-status validation, login, and a standalone GitHub open-pull-request CSV exporter.

## 1. Purpose

This repository implements four test cases requested for a QA automation technical challenge:

1. No unexpected console/JS errors on the FashionHub homepage.
2. Every link on the homepage returns `200`/`30x` and never `40x`.
3. A customer can log in with valid credentials.
4. Export the list of open pull requests for a GitHub repository to CSV.

The suite runs against any of three environments (local/staging/production) and across Chromium, Firefox and WebKit, and is designed to run unchanged in CI (Jenkins, Docker, GitHub Actions, etc.).

## 2. Technology stack

- [Playwright Test](https://playwright.dev/) - browser automation and test runner
- TypeScript
- Node.js (native `fetch`, no HTTP client dependency)
- npm

## 3. Prerequisites

- Node.js 20+ (developed and verified on Node.js 24)
- npm

## 4. Installation

```bash
npm ci
npx playwright install --with-deps
```

`npm ci` installs exact versions from `package-lock.json`. `playwright install` downloads the Chromium/Firefox/WebKit browser binaries used by the tests.

## 5. Running the tests

```bash
npm test                    # all test cases, all three browsers, default environment (production)
npm run test:chromium       # all test cases, Chromium only
npm run test:firefox        # all test cases, Firefox only
npm run test:webkit         # all test cases, WebKit only
```

Any Playwright CLI flag also works directly, e.g. a single file or a single test:

```bash
npx playwright test tests/login.spec.ts --project=chromium
```

## 6. Running against an environment

```bash
npm run test:local          # TEST_ENV=local
npm run test:staging        # TEST_ENV=staging
npm run test:production     # TEST_ENV=production (also the default)
```

Equivalent manual form:

```bash
# bash
TEST_ENV=local npx playwright test

# PowerShell
$env:TEST_ENV='local'; npx playwright test
```

A direct URL override is also supported and takes priority over everything else:

```bash
# bash
BASE_URL=http://localhost:4000/fashionhub/ npx playwright test

# PowerShell
$env:BASE_URL='http://localhost:4000/fashionhub/'; npx playwright test
```

## 7. Configuration precedence

The base URL is resolved once, in [`utils/environment.ts`](utils/environment.ts), in this order:

| Priority | Source                                      | Example                                    |
| -------- | -------------------------------------------- | ------------------------------------------- |
| 1        | `BASE_URL` env var                          | `BASE_URL=http://localhost:4000/fashionhub/` |
| 2        | `TEST_ENV` env var, looked up in `config/environments.json` | `TEST_ENV=staging`         |
| 3        | `defaultEnvironment` in `config/environments.json` | currently `"production"`             |

`TEST_ENV`/`BASE_URL` can be set via the command line, CI environment variables, or a local `.env` file (see [`.env.example`](.env.example); loaded automatically via `dotenv`). `dotenv` does **not** override a variable that already exists in the shell/CI environment, so the effective precedence is: (1) existing shell/CI environment variables, (2) values loaded from `.env` for anything not already set, (3) `defaultEnvironment` in `config/environments.json`. Within the resolved configuration, `BASE_URL` always wins over `TEST_ENV`. An unrecognized `TEST_ENV` value fails immediately with a clear error listing the valid names, instead of silently falling back to the wrong environment.

`config/environments.json` maps environment names to URLs:

```json
{
  "defaultEnvironment": "production",
  "environments": {
    "local": "http://localhost:4000/fashionhub/",
    "staging": "https://staging-env/fashionhub/",
    "production": "https://pocketaces2.github.io/fashionhub/"
  }
}
```

## 8. Running FashionHub locally

The challenge states a Docker image is available for running FashionHub locally, but **no image name/tag/registry was provided in the challenge material**. Rather than guess and document a command that might not work, this is flagged here explicitly: if you have the image reference, run it so it's reachable at `http://localhost:4000/fashionhub/` and then use `npm run test:local`.

## 9. Test Case 4: open pull requests CSV exporter

```bash
npm run prs
```

This compiles `scripts/` and `utils/` via `tsc` (see [Build](#13-build-procedure)) and runs the compiled exporter. By default it targets `appwrite/appwrite`; override with env vars:

```bash
# bash
GITHUB_OWNER=facebook GITHUB_REPO=react npm run prs

# PowerShell
$env:GITHUB_OWNER='facebook'; $env:GITHUB_REPO='react'; npm run prs
```

Output:

```
Fetching open pull requests for appwrite/appwrite...
Open pull requests: 476
CSV written to: output/open-pull-requests.csv
```

### CSV output

- Location: `output/open-pull-requests.csv` (directory is created automatically; gitignored, never committed)
- Columns: `title,created_date,author`
- Encoding: UTF-8, CRLF line endings
- Fields containing commas, double quotes or line breaks are quoted and escaped per RFC 4180 (see [`utils/csv.ts`](utils/csv.ts))
- Pagination: fetches 100 pull requests per page and keeps requesting subsequent pages until a page comes back with fewer than 100 results, so the count always reflects **all** open pull requests, not just the first page

### GitHub authentication (optional)

Unauthenticated requests are capped at 60/hour by GitHub. To raise that limit, [create a personal access token](https://github.com/settings/tokens) (no scopes needed for public repos) and set it locally:

```bash
GITHUB_TOKEN=ghp_xxx npm run prs
```

Never commit a real token. `.env` is gitignored for this reason; `.env.example` only contains placeholders.

## 10. Project structure

```
tests/
  console.spec.ts     - TC1: console/page error detection
  links.spec.ts       - TC2: link discovery + HTTP status/redirect validation
  login.spec.ts       - TC3: login flow
utils/
  environment.ts       - TEST_ENV/BASE_URL resolution and precedence
  github.ts            - paginated GitHub REST API client
  csv.ts               - generic, RFC 4180-compliant CSV serializer
scripts/
  export-open-prs.ts   - TC4 entry point (CLI script, not a Playwright test)
config/
  environments.json    - environment name -> base URL map
playwright.config.ts
tsconfig.json           - used for type-checking (tests + utils + scripts)
tsconfig.build.json      - used for compiling scripts/utils to dist/ (see below)
.env.example
```

No Page Object Model was introduced: the app has three simple, largely static pages, and each spec's locators are already scoped and readable without an extra abstraction layer.

## 11. Important implementation decisions

- **Console error detection (TC1):** listens for `console` (type `error` only) and `pageerror`, attached before navigation so nothing from the initial load is missed. A second test confirms the About page's known intentional error is actually detected, proving the mechanism isn't a false negative - see `console.spec.ts` for details.
- **URL joining gotcha:** `page.goto('/')` against a `baseURL` that itself has a path (`.../fashionhub/`) resolves to the *site root*, not the app root, per the WHATWG URL spec - it produced a real 404 during development. All navigations in this suite use path-relative targets (`''`, `'about.html'`, `'login.html'`) instead of root-relative ones, specifically to stay correct under a base URL with a subpath.
- **Link validation (TC2)** is split into an HTTP-only check (`APIRequestContext`, manual hop-by-hop redirect following) and a browser-navigation check (`page.goto`, redirects followed automatically) - see `links.spec.ts` for the mechanics. Non-HTTP(S) link types are intentionally skipped (see [Known assumptions](#12-known-assumptions--intentionally-skipped-link-types)).
  - **Status interpretation:** the brief specifies "200 or 30x, never 40x". This is implemented as an explicit engineering interpretation: any `2xx`/`3xx` response passes, anything `>= 400` fails. The brief doesn't address `5xx` directly; treating it as a failure is the more defensible reading, since only `200`/`30x` were ever declared acceptable.
- **Login (TC3):** the login page also renders a "create account" form sharing the same field labels, so the login form is scoped by its `#loginForm` id. Success is asserted via the actual post-login state, not merely that Login was clicked - see `login.spec.ts` for the specific assertions.
- **GitHub pagination (TC4):** pages are requested until one comes back with fewer than 100 items. GitHub's REST API also exposes a `Link: rel="next"` header for pagination; parsing it was deliberately skipped here in favor of this simpler strategy, which is sufficient for a single-purpose exporter.

## 12. Known assumptions / intentionally skipped link types

- The staging URL in `config/environments.json` (`https://staging-env/fashionhub/`) is the placeholder given in the challenge brief and is not a real, resolvable host. `TEST_ENV=staging` correctly resolves the configured URL; actually running tests against it will fail with a network/DNS error, not a test-logic error, until a real staging host is supplied.
- Link types intentionally **not** fetched over HTTP, with reasoning:
  | Type | Example | Why skipped |
  | --- | --- | --- |
  | Empty href | `href=""` | Not a distinct resource |
  | Fragment-only | `href="#"` | Same-page anchor, not a separate HTTP resource |
  | `mailto:` | `mailto:a@b.com` | Handled by the mail client, not fetchable over HTTP |
  | `tel:` | `tel:+1234567890` | Handled by the phone client, not fetchable over HTTP |
  | `javascript:` | `javascript:void(0)` | Executes script, not a navigation target |
  On the current homepage all six links are internal, root-relative `http(s)` links, so none of the above cases are currently exercised - the classifier still handles them defensively since the app's content could change.
- The FashionHub Docker image name/tag was not provided in the challenge material (see [Section 8](#8-running-fashionhub-locally)).

## 13. Build procedure

Playwright's test runner compiles `tests/**/*.spec.ts` and `playwright.config.ts` internally - no separate build step is needed to run `npm test`.

The standalone exporter script (`scripts/export-open-prs.ts`) is not run through Playwright, so it needs an explicit compile step:

```bash
npm run build       # tsc -p tsconfig.build.json -> dist/
npm run typecheck   # tsc --noEmit, checks tests + utils + scripts together
```

`npm run prs` runs `npm run build` automatically first (via the `preprs` npm lifecycle script).

## 14. CI compatibility

- Browsers run headless by default (Playwright's default), so no display server is required in CI/Docker/Jenkins.
- When `CI=true` is present in the environment, `playwright.config.ts` switches the reporter to `list` + JUnit XML (`test-results/junit.xml`) instead of the interactive HTML report, enables one retry for flake tolerance, and pins execution to a single worker for deterministic runs. Some CI systems (e.g. GitHub Actions) set `CI=true` automatically; Jenkins does not do this on its own, so set it explicitly in the job/pipeline if this behavior is wanted.
- All configuration (environment, credentials, GitHub token) is supplied via environment variables, so no repository file needs to change between local, staging, production, or CI runs.
- Typical Jenkins/Docker invocation:
  ```bash
  npm ci
  npx playwright install --with-deps
  TEST_ENV=staging npm test
  ```

## 15. Troubleshooting

- **`Unknown TEST_ENV "..."` error:** the value doesn't match a key in `config/environments.json`. Valid values are printed in the error message.
- **Browsers fail to launch / missing system libraries:** re-run `npx playwright install --with-deps` (installs OS-level dependencies as well as the browser binaries).
- **`npm run prs` fails with a rate limit error:** you're unauthenticated and have exceeded 60 requests/hour; set `GITHUB_TOKEN` (see [Section 9](#9-test-case-4-open-pull-requests-csv-exporter)).
- **Staging tests fail with a DNS/connection error:** expected - see [Known assumptions](#12-known-assumptions--intentionally-skipped-link-types).
