export interface PullRequestSummary {
  title: string;
  createdAt: string;
  author: string;
}

export interface FetchOpenPullRequestsOptions {
  owner: string;
  repo: string;
  token?: string;
}

interface GitHubPullRequest {
  title: string;
  created_at: string;
  user: { login: string } | null;
}

const GITHUB_API_BASE = 'https://api.github.com';
const PER_PAGE = 100;

/**
 * Fetches every open pull request for a repository via the GitHub REST API.
 *
 * Requests use the maximum page size of 100. Pages are fetched sequentially
 * until a response contains fewer than PER_PAGE items.
 *
 * GitHub also exposes pagination through the Link response header; explicit
 * page-number pagination is used here as a simpler approach for this focused
 * exporter.
 */
export async function fetchOpenPullRequests({ owner, repo, token }: FetchOpenPullRequestsOptions): Promise<PullRequestSummary[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'fashionhub-qa-challenge',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const pullRequests: PullRequestSummary[] = [];
  let page = 1;

  for (;;) {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls?state=open&per_page=${PER_PAGE}&page=${page}`;
    const response = await fetch(url, { headers });

    if (!response.ok) {
      throw new Error(await describeError(response, token));
    }

    const body = (await response.json()) as GitHubPullRequest[];
    for (const pr of body) {
      pullRequests.push({
        title: pr.title,
        createdAt: pr.created_at,
        author: pr.user?.login ?? 'unknown',
      });
    }

    if (body.length < PER_PAGE) {
      break;
    }
    page += 1;
  }

  return pullRequests;
}

async function describeError(response: Response, token?: string): Promise<string> {
  if (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0') {
    const resetHeader = response.headers.get('x-ratelimit-reset');
    const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : 'unknown time';
    const hint = token
      ? 'The provided GITHUB_TOKEN has hit its rate limit.'
      : 'No GITHUB_TOKEN was provided, so requests are capped at 60/hour. Set GITHUB_TOKEN to raise the limit.';
    return `GitHub API rate limit exceeded (resets at ${resetAt}). ${hint}`;
  }
  if (response.status === 404) {
    return 'GitHub repository not found (404). Check GITHUB_OWNER and GITHUB_REPO.';
  }
  const body = await response.text().catch(() => '');
  return `GitHub API request failed: ${response.status} ${response.statusText}. ${body}`;
}
