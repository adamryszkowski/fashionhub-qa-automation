import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/** Safety cap so a redirect loop fails fast instead of hanging the run. */
const MAX_REDIRECT_HOPS = 10;

/**
 * Status codes that mean "follow Location to another URL". Not every 3xx
 * belongs here: 304 (Not Modified) and 300 (Multiple Choices) are 3xx but
 * don't represent a redirect to a single other resource and aren't required
 * to carry a Location header, so treating them the same as 301/302/etc.
 * would misclassify a valid response as a malformed redirect.
 */
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type ClassifiedLink =
  | { kind: 'checkable'; href: string; absoluteUrl: string }
  | { kind: 'skipped'; href: string; reason: string };

/**
 * Classifies a raw href attribute value found on the page.
 *
 * Only http/https links are meaningful to fetch over HTTP. Everything else
 * is intentionally skipped, for reasons documented in README:
 * - empty href            -> not a distinct resource (browsers treat it as the current page)
 * - fragment-only (#...)  -> same-page anchor, not a separate HTTP resource
 * - mailto: / tel:        -> handled by the OS/mail or phone client, not fetchable over HTTP
 * - javascript:            -> executes script, not a navigation target
 * - any other scheme      -> not an HTTP(S) resource this check can validate
 */
function classifyLink(href: string, pageUrl: string): ClassifiedLink {
  const trimmed = href.trim();

  if (!trimmed) {
    return { kind: 'skipped', href, reason: 'empty href' };
  }
  if (trimmed.startsWith('#')) {
    return { kind: 'skipped', href, reason: 'fragment-only link' };
  }
  if (/^mailto:/i.test(trimmed)) {
    return { kind: 'skipped', href, reason: 'mailto link' };
  }
  if (/^tel:/i.test(trimmed)) {
    return { kind: 'skipped', href, reason: 'tel link' };
  }
  if (/^javascript:/i.test(trimmed)) {
    return { kind: 'skipped', href, reason: 'javascript: pseudo-protocol' };
  }

  let absolute: URL;
  try {
    absolute = new URL(trimmed, pageUrl);
  } catch {
    return { kind: 'skipped', href, reason: 'not a parsable URL' };
  }

  if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') {
    return { kind: 'skipped', href, reason: `unsupported protocol "${absolute.protocol}"` };
  }

  return { kind: 'checkable', href, absoluteUrl: absolute.toString() };
}

/** Visits the homepage and returns the deduplicated set of checkable http(s) links. */
async function collectCheckableLinks(page: Page): Promise<string[]> {
  // Same deterministic readiness strategy as console.spec.ts: wait for the
  // 'load' event, then assert a concrete piece of UI is actually rendered,
  // instead of relying on 'networkidle' (which Playwright itself advises
  // against for app-readiness).
  await page.goto('', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { name: 'FashionHub', exact: true })).toBeVisible();

  const hrefs = await page.locator('a[href]').evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href') ?? ''));
  const pageUrl = page.url();

  const checkable = new Set<string>();
  const skipped: { href: string; reason: string }[] = [];

  for (const href of hrefs) {
    const classified = classifyLink(href, pageUrl);
    if (classified.kind === 'skipped') {
      skipped.push({ href: classified.href, reason: classified.reason });
    } else {
      checkable.add(classified.absoluteUrl);
    }
  }

  if (skipped.length > 0) {
    console.log(`[links.spec] Skipped ${skipped.length} non-HTTP link(s): ${JSON.stringify(skipped)}`);
  }

  return [...checkable];
}

interface RedirectHop {
  url: string;
  status: number;
}

/**
 * Follows a redirect chain manually (maxRedirects: 0 on every hop) so
 * intermediate 30x responses are inspected directly instead of being
 * silently collapsed into a final 200 by automatic redirect following.
 *
 * Throws (rather than just stopping) when the chain doesn't cleanly resolve,
 * so a redirect loop or a malformed redirect fails the test instead of
 * silently passing - a chain that never leaves the 3xx range would otherwise
 * satisfy "every hop is < 400" without actually reaching a real destination.
 */
async function followRedirectChain(request: APIRequestContext, startUrl: string): Promise<RedirectHop[]> {
  const chain: RedirectHop[] = [];
  let currentUrl = startUrl;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const response = await request.get(currentUrl, { maxRedirects: 0 });
    const status = response.status();
    chain.push({ url: currentUrl, status });

    if (!REDIRECT_STATUSES.has(status)) {
      return chain;
    }

    const location = response.headers()['location'];
    if (!location) {
      throw new Error(
        `${currentUrl} returned HTTP ${status} (a redirect) with no Location header - malformed redirect. ` +
          `Chain so far: ${describeChain(chain)}`,
      );
    }

    currentUrl = new URL(location, currentUrl).toString();
  }

  throw new Error(
    `${startUrl} did not resolve within ${MAX_REDIRECT_HOPS} redirect hops (possible redirect loop). ` +
      `Chain so far: ${describeChain(chain)}`,
  );
}

function describeChain(chain: RedirectHop[]): string {
  return chain.map((hop) => `${hop.status} ${hop.url}`).join(' -> ');
}

/** Asserts the "200 or 30x, never 40x" rule precisely: 2xx or 3xx, not just "< 400". */
function assertAcceptedStatus(status: number, description: string): void {
  const message = `${description} - expected a 2xx or 3xx status`;
  expect(status, message).toBeGreaterThanOrEqual(200);
  expect(status, message).toBeLessThan(400);
}

test.describe('Homepage link validation', () => {
  // HTTP-level check: fetches each link directly (no browser rendering) and
  // inspects the full redirect chain so every hop is validated explicitly.
  test('every link returns 200 or 30x, never 40x, over HTTP', async ({ page, request }) => {
    const links = await collectCheckableLinks(page);
    expect(links.length, 'no checkable http(s) links were found on the homepage').toBeGreaterThan(0);

    const chains = await Promise.all(links.map((link) => followRedirectChain(request, link)));

    for (const chain of chains) {
      for (const hop of chain) {
        assertAcceptedStatus(hop.status, `${hop.url} returned HTTP ${hop.status}`);
      }
    }
  });

  // Browser-level check: actually navigates to each link to confirm it is
  // visitable, independent of the HTTP-only check above. The browser follows
  // redirects automatically, so this validates the final destination only.
  test('every link is visitable in the browser', async ({ page }) => {
    const links = await collectCheckableLinks(page);
    expect(links.length, 'no checkable http(s) links were found on the homepage').toBeGreaterThan(0);

    for (const link of links) {
      const response = await page.goto(link);
      expect(response, `navigating to ${link} produced no response`).not.toBeNull();
      assertAcceptedStatus(response!.status(), `${link} was not visitable (final status ${response!.status()})`);
    }
  });
});
