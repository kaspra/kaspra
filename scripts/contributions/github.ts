import { validateDays, type Day } from './archive.ts';

const DISCOVER = `query ArchiveYears {
  viewer {
    login
    contributionsCollection { contributionYears }
  }
}`;

const CALENDAR = `query ArchiveCalendar($from: DateTime!, $to: DateTime!) {
  viewer {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

type Fetcher = typeof fetch;

export function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Unexpected response structure.');
  }
  return value as Record<string, unknown>;
}

async function graphql(token: string, query: string, variables: Record<string, string>, fetcher: Fetcher): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetcher('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    });
  } catch {
    throw new Error('GitHub request failed or timed out. Retry the command when connectivity is restored.');
  }
  if (!response.ok) {
    throw new Error(`GitHub returned HTTP ${response.status}. Check the token, permissions, SSO authorization, and rate limits.`);
  }
  // Never log the token, raw responses, or API error messages.
  let payload: Record<string, unknown>;
  try {
    payload = object(await response.json());
  } catch {
    throw new Error('GitHub returned an invalid JSON response.');
  }
  if (payload.errors !== undefined && (!Array.isArray(payload.errors) || payload.errors.length > 0)) {
    throw new Error('GitHub returned GraphQL errors (possibly partial data). Check permissions, SSO, and rate limits; nothing from this response was saved.');
  }
  return object(object(payload.data).viewer);
}

export async function discoverYears(token: string, owner: string, fetcher: Fetcher = fetch): Promise<number[]> {
  const viewer = await graphql(token, DISCOVER, {}, fetcher);
  if (typeof viewer.login !== 'string' || viewer.login.toLowerCase() !== owner.toLowerCase()) {
    throw new Error('The token account does not match contributionArchive.username in package.json.');
  }
  const years = object(viewer.contributionsCollection).contributionYears;
  const current = new Date().getUTCFullYear();
  if (!Array.isArray(years) || years.some(year => !Number.isInteger(year) || year < 2008 || year > current)) {
    throw new Error('GitHub returned invalid contribution years.');
  }
  return [...new Set<number>([...years, current])].sort((a, b) => a - b);
}

export async function fetchYear(token: string, year: number, now = new Date(), fetcher: Fetcher = fetch): Promise<Day[]> {
  const from = `${year}-01-01T00:00:00.000Z`;
  const to = year === now.getUTCFullYear() ? now.toISOString() : `${year}-12-31T23:59:59.999Z`;
  const viewer = await graphql(token, CALENDAR, { from, to }, fetcher);
  const calendar = object(object(viewer.contributionsCollection).contributionCalendar);
  if (!Array.isArray(calendar.weeks)) throw new Error('GitHub returned an invalid contribution calendar.');
  const days = calendar.weeks.flatMap((week: unknown) => {
    const contributionDays = object(week).contributionDays;
    if (!Array.isArray(contributionDays)) throw new Error('GitHub returned an invalid contribution week.');
    return contributionDays.map((value: unknown) => {
      const day = object(value);
      return { date: day.date, count: day.contributionCount };
    });
  });
  return validateDays(days, year, to.slice(0, 10));
}
