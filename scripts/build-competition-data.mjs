#!/usr/bin/env node

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'config', 'competition.json');

const GRAPHQL_QUERY = `
  query CompetitionUser($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      name
      avatarUrl(size: 200)
      url
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            firstDay
            contributionDays {
              contributionCount
              date
            }
          }
        }
        restrictedContributionsCount
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
      }
    }
  }
`;

function getToken() {
  return process.env.COMPETITION_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '';
}

function getDateRange(year) {
  const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
  const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59));
  const now = new Date();
  const to = now < from ? from : now > yearEnd ? yearEnd : now;

  return { from, to };
}

async function loadConfig() {
  const raw = await readFile(configPath, 'utf8');
  return JSON.parse(raw);
}

async function githubGraphql(query, variables, token) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'contribution-competition'
    },
    body: JSON.stringify({ query, variables })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL ${response.status}: ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    const error = new Error(payload.errors.map((item) => item.message).join('; '));
    error.notFound = payload.errors.every((item) => item.type === 'NOT_FOUND');
    throw error;
  }

  return payload.data;
}

async function fetchCompetitor(login, range, token) {
  let data;
  try {
    data = await githubGraphql(
      GRAPHQL_QUERY,
      {
        login,
        from: range.from.toISOString(),
        to: range.to.toISOString()
      },
      token
    );
  } catch (error) {
    if (error.notFound) data = { user: null };
    else throw error;
  }

  if (!data.user) {
    // Conta excluida/renomeada/suspensa: ignora em vez de derrubar o build inteiro.
    console.warn(`::warning::Usuario nao encontrado no GitHub, ignorado: ${login}`);
    return null;
  }

  const contributions = data.user.contributionsCollection;
  const publicCommits = contributions.totalCommitContributions;
  const restrictedContributions = contributions.restrictedContributionsCount;
  const estimatedCommits = publicCommits + restrictedContributions;

  const weeklyHistory = contributions.contributionCalendar.weeks.map((week) => {
    const total = week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0);
    return { week: week.firstDay, contributions: total };
  });

  return {
    username: data.user.login,
    name: data.user.name || data.user.login,
    avatar: data.user.avatarUrl,
    profile: data.user.url,
    contributions: contributions.contributionCalendar.totalContributions,
    commits: estimatedCommits,
    publicCommits,
    pullRequests: contributions.totalPullRequestContributions,
    reviews: contributions.totalPullRequestReviewContributions,
    issues: contributions.totalIssueContributions,
    restrictedContributions,
    weeklyHistory
  };
}

function sortCompetitors(competitors) {
  return competitors.sort((left, right) => {
    return (
      right.commits - left.commits ||
      right.contributions - left.contributions ||
      right.pullRequests - left.pullRequests ||
      left.username.localeCompare(right.username)
    );
  });
}

async function main() {
  const token = getToken();
  if (!token) {
    throw new Error('Defina COMPETITION_GITHUB_TOKEN ou GITHUB_TOKEN para gerar os dados.');
  }

  const config = await loadConfig();
  const range = getDateRange(config.year);
  // Quem saiu da empresa continua no ranking, mas com o predio pegando fogo.
  const departed = new Set((config.departed || []).map((login) => login.toLowerCase()));
  const competitors = (
    await Promise.all(config.competitors.map((login) => fetchCompetitor(login, range, token)))
  )
    .filter(Boolean)
    .map((competitor) => ({
      ...competitor,
      departed: departed.has(competitor.username.toLowerCase())
    }));

  if (competitors.length === 0) {
    throw new Error('Nenhum competidor encontrado no GitHub.');
  }

  const generatedAt = new Date().toISOString();

  const output = {
    title: config.title,
    subtitle: config.subtitle,
    year: config.year,
    updatedAt: generatedAt,
    generatedAt,
    range: {
      from: range.from.toISOString(),
      to: range.to.toISOString()
    },
    competitors: sortCompetitors(competitors)
  };

  const outputDir = path.join(rootDir, 'data');
  const latestOutputPath = path.join(outputDir, 'competition.json');
  const yearOutputPath = path.join(outputDir, `competition-${config.year}.json`);

  // Read previous data BEFORE overwriting for rank change detection
  const webhookUrl = process.env.COMPETITION_WEBHOOK_URL;
  let previousData = null;
  if (webhookUrl) {
    try {
      previousData = JSON.parse(await readFile(latestOutputPath, 'utf8'));
    } catch {
      // No previous data, skip
    }
  }

  await mkdir(outputDir, { recursive: true });
  await writeFile(latestOutputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  await writeFile(yearOutputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(`Dados atualizados em ${latestOutputPath} e ${yearOutputPath}`);

  if (webhookUrl && previousData) {
    await notifyRankChanges(previousData, output, webhookUrl);
  }
}

async function notifyRankChanges(previousData, newData, webhookUrl) {
  // Considera so quem continua na competicao, para que a saida de alguem
  // nao gere falsas "ultrapassagens".
  const currentUsers = new Set(newData.competitors.map((c) => c.username));
  const previousRanks = new Map(
    (previousData.competitors || [])
      .filter((c) => currentUsers.has(c.username))
      .map((c, i) => [c.username, i + 1])
  );

  const messages = [];
  for (const [index, competitor] of newData.competitors.entries()) {
    const newRank = index + 1;
    const oldRank = previousRanks.get(competitor.username);
    if (oldRank && newRank < oldRank) {
      const passed = [...previousRanks.entries()]
        .filter(([, rank]) => rank >= newRank && rank < oldRank)
        .map(([name]) => name);
      messages.push(
        `${competitor.username} subiu do ${oldRank}o para o ${newRank}o lugar, ultrapassando ${passed.join(', ')}!`
      );
    }
  }

  if (messages.length === 0) return;

  const text = `Contribution Competition - Mudancas no ranking!\n${messages.join('\n')}`;
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text })
    });
    console.log('Notificacao de ultrapassagem enviada.');
  } catch (error) {
    console.warn(`Falha ao enviar webhook: ${error.message}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
