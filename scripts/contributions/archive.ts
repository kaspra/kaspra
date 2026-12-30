import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export type Day = { date: string; count: number };
const DAY_MS = 86_400_000;

export function isErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export function datesInYear(year: number, through = `${year}-12-31`): string[] {
  const dates: string[] = [];
  for (let time = Date.UTC(year, 0, 1); time <= Date.parse(`${through}T00:00:00Z`); time += DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
}

/** Reject malformed, duplicate, missing, foreign-year, and future dates. */
export function validateDays(value: unknown, year: number, through?: string): Day[] {
  if (!Number.isInteger(year) || year < 2008 || year > new Date().getUTCFullYear()) {
    throw new Error('Invalid contribution year.');
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Empty or invalid calendar for ${year}.`);
  }
  const seen = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);
  const days = value.map((entry: unknown): Day => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Invalid daily record for ${year}.`);
    }
    const day = entry as Record<string, unknown>;
    if (Object.keys(day).sort().join(',') !== 'count,date' ||
        typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
        !day.date.startsWith(`${year}-`) || day.date > today ||
        typeof day.count !== 'number' || !Number.isSafeInteger(day.count) || day.count < 0 ||
        seen.has(day.date)) {
      throw new Error(`Invalid or duplicate daily record for ${year}.`);
    }
    seen.add(day.date);
    return { date: day.date, count: day.count };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const expected = datesInYear(year, through ?? days.at(-1)!.date);
  if (expected.length !== days.length || days.some((day, index) => day.date !== expected[index])) {
    throw new Error(`Incomplete or invalid calendar for ${year}; no data was saved.`);
  }
  return days;
}

/** One record per date; never add overlapping snapshots or lower saved counts. */
export function mergeDays(saved: Day[], observed: Day[]): Day[] {
  const merged = new Map(saved.map(day => [day.date, day.count]));
  for (const day of observed) {
    merged.set(day.date, Math.max(merged.get(day.date) ?? 0, day.count));
  }
  return [...merged].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));
}

export function serialize(days: Day[]): string {
  return `${JSON.stringify(days, null, 2)}\n`;
}

async function entries(path: string): Promise<string[]> {
  try {
    return await readdir(path);
  } catch (error) {
    if (isErrorCode(error, 'ENOENT')) return [];
    throw error;
  }
}

export async function archiveYears(root: string): Promise<number[]> {
  const files = (await entries(join(root, 'contributions')))
    .filter(name => /^\d{4}\.json$/.test(name)).map(name => Number(name.slice(0, 4)));
  const history = (await entries(join(root, 'contributions', '.history')))
    .filter(name => /^\d{4}$/.test(name)).map(Number);
  return [...new Set([...files, ...history])].sort((a, b) => a - b);
}

export async function loadYear(root: string, year: number): Promise<Day[]> {
  const history = join(root, 'contributions', '.history', String(year));
  const snapshots = (await entries(history)).filter(name => /^[a-f0-9]{64}\.json$/.test(name));
  let merged: Day[] = [];
  for (const path of [join(root, 'contributions', `${year}.json`), ...snapshots.map(name => join(history, name))]) {
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if (isErrorCode(error, 'ENOENT')) continue;
      throw error;
    }
    try {
      const expectedDigest = /([a-f0-9]{64})\.json$/.exec(path)?.[1];
      if (expectedDigest && createHash('sha256').update(text).digest('hex') !== expectedDigest) {
        throw new Error('Snapshot integrity check failed.');
      }
      merged = mergeDays(merged, validateDays(JSON.parse(text), year));
    } catch {
      throw new Error(`Invalid archive file: ${path}. Restore a valid copy before continuing.`);
    }
  }
  return merged;
}

/** Publish a fully written file; immutable snapshots use an exclusive hard link. */
export async function atomicWrite(path: string, content: string, immutable = false): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.archive-tmp`;
  try {
    const file = await open(temporary, 'wx', 0o600);
    try {
      await file.writeFile(content, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    if (immutable) {
      try {
        await link(temporary, path);
      } catch (error) {
        if (!isErrorCode(error, 'EEXIST')) throw error;
        if (await readFile(path, 'utf8') !== content) {
          throw new Error('An immutable archive snapshot has changed; refusing to overwrite it.');
        }
      }
    } else {
      await rename(temporary, path);
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

async function snapshot(root: string, year: number, days: Day[]): Promise<void> {
  const text = serialize(days);
  const digest = createHash('sha256').update(text).digest('hex');
  await atomicWrite(join(root, 'contributions', '.history', String(year), `${digest}.json`), text, true);
}

export async function saveYear(root: string, year: number, observed: Day[]): Promise<{ days: Day[]; retained: number }> {
  const incoming = validateDays(observed, year);
  const saved = await loadYear(root, year);
  const days = mergeDays(saved, incoming);
  const retained = incoming.filter(day => (saved.find(old => old.date === day.date)?.count ?? 0) > day.count).length;
  // Preserve both versions before replacing the portable year file.
  if (saved.length) await snapshot(root, year, saved);
  await snapshot(root, year, days);
  await atomicWrite(join(root, 'contributions', `${year}.json`), serialize(days));
  return { days, retained };
}

export async function withArchiveLock<T>(root: string, work: () => Promise<T>): Promise<T> {
  const path = join(root, '.contributions.lock');
  let lock;
  try {
    lock = await open(path, 'wx', 0o600);
  } catch (error) {
    if (isErrorCode(error, 'EEXIST')) {
      throw new Error('Archive is locked. If no archive command is running, remove .contributions.lock and retry.');
    }
    throw error;
  }
  try {
    return await work();
  } finally {
    await lock.close();
    await rm(path, { force: true });
  }
}
