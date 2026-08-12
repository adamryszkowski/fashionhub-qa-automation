import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fetchOpenPullRequests } from '../utils/github';
import { toCsv } from '../utils/csv';

const owner = process.env.GITHUB_OWNER || 'appwrite';
const repo = process.env.GITHUB_REPO || 'appwrite';
const token = process.env.GITHUB_TOKEN;
const outputPath = path.join('output', 'open-pull-requests.csv');

async function main(): Promise<void> {
  console.log(`Fetching open pull requests for ${owner}/${repo}...`);
  const pullRequests = await fetchOpenPullRequests({ owner, repo, token });

  const csv = toCsv(pullRequests, [
    { header: 'title', value: (pr) => pr.title },
    { header: 'created_date', value: (pr) => pr.createdAt },
    { header: 'author', value: (pr) => pr.author },
  ]);

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, csv, 'utf-8');

  console.log(`Open pull requests: ${pullRequests.length}`);
  console.log(`CSV written to: ${outputPath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
