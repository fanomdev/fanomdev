import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping fetch; render.mjs will use sample data.');
  console.log('Add a GITHUB_TOKEN to your repository secrets to fetch real numbers.');
  process.exit(0);
}

const to = new Date();
const from = new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);

const query = `
  query ProfileData($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      name
      createdAt
      followers { totalCount }
      repositories(first: 100, ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
        totalCount
        nodes {
          name
          description
          pushedAt
          stargazerCount
          primaryLanguage { name }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name } }
          }
        }
      }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { date contributionCount }
          }
        }
      }
    }
  }
`;

try {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'squares-profile',
    },
    body: JSON.stringify({
      query,
      variables: { login: config.username, from: from.toISOString(), to: to.toISOString() },
    }),
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned ${response.status}: ${await response.text()}`);
  }

  const payload = await response.json();
  if (payload.errors) {
    throw new Error(payload.errors.map((e) => e.message).join('; '));
  }

  const user = payload.data.user;
  const days = user.contributionsCollection.contributionCalendar.weeks.flatMap(
    (week) => week.contributionDays,
  );

  let longest = 0;
  let current = 0;
  let longestStart = null;
  let longestEnd = null;
  let runStart = null;
  for (const day of days) {
    if (day.contributionCount > 0) {
      if (current === 0) runStart = day.date;
      current += 1;
      if (current > longest) {
        longest = current;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      current = 0;
    }
  }
  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].contributionCount > 0) currentStreak += 1;
    else break;
  }

  const languageBytes = {};
  for (const repo of user.repositories.nodes) {
    for (const edge of repo.languages.edges) {
      languageBytes[edge.node.name] = (languageBytes[edge.node.name] || 0) + edge.size;
    }
  }
  const totalBytes = Object.values(languageBytes).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(languageBytes)
    .map(([name, bytes]) => ({ name, percent: (bytes / totalBytes) * 100 }))
    .sort((a, b) => b.percent - a.percent);

  const data = {
    fetchedAt: new Date().toISOString(),
    sample: false,
    username: user.login,
    createdYear: new Date(user.createdAt).getFullYear(),
    repos: user.repositories.nodes.map((r) => ({
      name: r.name,
      description: r.description,
      pushedAt: r.pushedAt,
      language: r.primaryLanguage?.name || null,
    })),
    stats: {
      commits: user.contributionsCollection.totalCommitContributions,
      prs: user.contributionsCollection.totalPullRequestContributions,
      issues: user.contributionsCollection.totalIssueContributions,
      stars: user.repositories.nodes.reduce((sum, r) => sum + r.stargazerCount, 0),
      repos: user.repositories.totalCount,
      followers: user.followers.totalCount,
    },
    calendar: {
      total: user.contributionsCollection.contributionCalendar.totalContributions,
      currentStreak,
      longestStreak: longest,
      longestStart,
      longestEnd,
      days: days.map((d) => ({ date: d.date, count: d.contributionCount })),
    },
    languages,
  };

  await fs.mkdir(path.join(here, 'data'), { recursive: true });
  await fs.writeFile(path.join(here, 'data', 'github.json'), JSON.stringify(data, null, 2));
  console.log(`Fetched real GitHub data for ${user.login}.`);
} catch (err) {
  console.error('Fetch failed:', err.message);
  console.error('render.mjs will fall back to sample data.');
  process.exit(0);
}
