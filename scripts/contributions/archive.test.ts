import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { archiveYears, atomicWrite, datesInYear, loadYear, mergeDays, saveYear, serialize, validateDays, withArchiveLock, type Day } from './archive.ts';
import { discoverYears, fetchYear } from './github.ts';
import { generate, renderYear, replaceReadmeSection, statistics } from './heatmap.ts';

const original: Day[] = [
  { date: '2024-01-01', count: 8 },
  { date: '2024-01-02', count: 2 },
  { date: '2024-01-03', count: 0 },
];
const reduced: Day[] = [
  { date: '2024-01-01', count: 0 },
  { date: '2024-01-02', count: 5 },
  { date: '2024-01-03', count: 0 },
  { date: '2024-01-04', count: 3 },
];

async function fixture(t: { after: (fn: () => Promise<void>) => void }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'contribution-archive-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

function respond(value: unknown, status = 200): typeof fetch {
  return async () => new Response(JSON.stringify(value), { status });
}

function calendar(days: Day[]): unknown {
  return { data: { viewer: { contributionsCollection: { contributionCalendar: {
    weeks: [{ contributionDays: days.map(day => ({ date: day.date, contributionCount: day.count })) }],
  } } } } };
}

test('overlapping and repeated observations never sum counts or lose saved dates', () => {
  const expected = [original[0], reduced[1], reduced[2], reduced[3]];
  assert.deepEqual(mergeDays(original, reduced), expected);
  assert.deepEqual(mergeDays(expected, reduced), expected);
  assert.deepEqual(mergeDays(expected, original), expected);
  assert.equal(statistics(expected).total, 16);
});

test('calendar validation rejects duplicates, gaps, wrong years, extra fields, and invalid counts', () => {
  const invalid: unknown[] = [
    [], [...original, original[0]], [original[0], original[2]], original.slice(1),
    [{ date: '2023-01-01', count: 1 }], [{ date: '2024-01-01', count: -1 }],
    [{ date: '2024-01-01', count: 0.5 }], [{ date: '2024-01-01', count: Number.MAX_VALUE }],
    [{ date: '2024-01-01', count: 1, repository: 'must-not-be-stored' }],
    [...original, { date: '2024-01-40', count: 1 }],
  ];
  for (const value of invalid) assert.throws(() => validateDays(value, 2024));
  assert.throws(() => validateDays(original, 2024, '2024-01-04'), /Incomplete/);
  assert.deepEqual(validateDays([...original].reverse(), 2024), original);
});

test('leap years and non-leap years have exact coverage', () => {
  assert.equal(datesInYear(2024).length, 366);
  assert.equal(datesInYear(2023).length, 365);
  const full = datesInYear(2024).map(date => ({ date, count: 0 }));
  assert.equal(validateDays(full, 2024, '2024-12-31').length, 366);
  assert.throws(() => validateDays(full.filter(day => day.date !== '2024-02-29'), 2024));
});

test('saving retains inaccessible history, deduplicates snapshots, and recovers missing/lowered year files', async t => {
  const root = await fixture(t);
  await saveYear(root, 2024, original);
  const result = await saveYear(root, 2024, reduced);
  assert.equal(result.retained, 1);
  assert.equal(statistics(result.days).total, 16);
  const path = join(root, 'contributions', '2024.json');
  const stable = await readFile(path, 'utf8');
  await saveYear(root, 2024, reduced);
  assert.equal(await readFile(path, 'utf8'), stable);
  assert.equal((await readdir(join(root, 'contributions', '.history', '2024'))).length, 2);
  await writeFile(path, serialize(reduced));
  assert.deepEqual(await loadYear(root, 2024), result.days);
  await rm(path);
  assert.deepEqual(await archiveYears(root), [2024]);
  assert.deepEqual(await loadYear(root, 2024), result.days);
  await saveYear(root, 2024, reduced);
  assert.equal(await readFile(path, 'utf8'), stable);
  const records = JSON.parse(stable) as Record<string, unknown>[];
  assert.ok(records.every(day => Object.keys(day).sort().join(',') === 'count,date'));
});

test('invalid saved or observed records fail without replacing the year file', async t => {
  const root = await fixture(t);
  await saveYear(root, 2024, original);
  const path = join(root, 'contributions', '2024.json');
  const before = await readFile(path, 'utf8');
  await assert.rejects(saveYear(root, 2024, [...original, original[0]]));
  assert.equal(await readFile(path, 'utf8'), before);
  await writeFile(path, '{broken');
  await assert.rejects(saveYear(root, 2024, reduced), /Invalid archive file/);
  assert.equal(await readFile(path, 'utf8'), '{broken');
});

test('immutable writes refuse replacement and clean temporary files', async t => {
  const root = await fixture(t);
  const path = join(root, 'snapshot.json');
  await atomicWrite(path, serialize(original), true);
  await atomicWrite(path, serialize(original), true);
  await assert.rejects(atomicWrite(path, serialize(reduced), true), /refusing to overwrite/);
  assert.equal(await readFile(path, 'utf8'), serialize(original));
  assert.deepEqual(await readdir(root), ['snapshot.json']);
});

test('modified recovery snapshots fail integrity validation without changing portable history', async t => {
  const root = await fixture(t);
  await saveYear(root, 2024, original);
  const directory = join(root, 'contributions', '.history', '2024');
  const [name] = await readdir(directory);
  await writeFile(join(directory, name), serialize(reduced));
  await assert.rejects(saveYear(root, 2024, reduced), /Invalid archive file/);
  assert.equal(await readFile(join(root, 'contributions', '2024.json'), 'utf8'), serialize(original));
});

test('lock prevents concurrent commands and is released even after errors', async t => {
  const root = await fixture(t);
  await withArchiveLock(root, async () => {
    await assert.rejects(withArchiveLock(root, async () => undefined), /Archive is locked/);
  });
  await assert.rejects(withArchiveLock(root, async () => { throw new Error('test interruption'); }));
  await withArchiveLock(root, async () => undefined);
  assert.deepEqual(await readdir(root), []);
});

test('discovery checks account identity and discovers all reported years, including current year', async () => {
  const response = { data: { viewer: { login: 'Kaspra', contributionsCollection: { contributionYears: [2024, 2010, 2024] } } } };
  assert.deepEqual(await discoverYears('test-only', 'kaspra', respond(response)), [2010, 2024, new Date().getUTCFullYear()]);
  await assert.rejects(discoverYears('test-only', 'another-user', respond(response)), /does not match/);
});

test('GraphQL queries request daily aggregates, use exact year boundaries, and preserve leap day', async () => {
  const full = datesInYear(2024).map(date => ({ date, count: date === '2024-02-29' ? 7 : 0 }));
  const mock: typeof fetch = async (url, options) => {
    assert.equal(url, 'https://api.github.com/graphql');
    const body = JSON.parse(String(options?.body)) as { query: string; variables: Record<string, string> };
    assert.equal(body.variables.from, '2024-01-01T00:00:00.000Z');
    assert.equal(body.variables.to, '2024-12-31T23:59:59.999Z');
    assert.match(body.query, /date contributionCount/);
    assert.doesNotMatch(body.query, /repository|commit|message|organization/i);
    return new Response(JSON.stringify(calendar(full)));
  };
  assert.deepEqual(await fetchYear('test-only', 2024, new Date('2025-02-01T00:00:00Z'), mock), full);
});

test('current-year fetch stops at the supplied UTC instant and rejects incomplete responses', async () => {
  const mock: typeof fetch = async (_url, options) => {
    const body = JSON.parse(String(options?.body)) as { variables: { to: string } };
    assert.equal(body.variables.to, '2024-01-03T13:24:00.000Z');
    return new Response(JSON.stringify(calendar(original)));
  };
  assert.deepEqual(await fetchYear('test-only', 2024, new Date('2024-01-03T13:24:00Z'), mock), original);
  await assert.rejects(fetchYear('test-only', 2024, new Date('2025-01-01T00:00:00Z'), respond(calendar(original))), /Incomplete/);
});

test('partial GraphQL errors, HTTP failures, and network errors are rejected without exposing payloads', async () => {
  const failures: (typeof fetch)[] = [
    respond({ data: { viewer: {} }, errors: [{ message: 'private-error-detail' }] }),
    respond({ message: 'private-error-detail' }, 401),
    respond({ message: 'private-error-detail' }, 429),
    async () => { throw new Error('private-error-detail'); },
    async () => new Response('private-error-detail'),
  ];
  for (const mock of failures) {
    await assert.rejects(discoverYears('secret-test-token', 'kaspra', mock), (error: Error) => {
      assert.doesNotMatch(error.message, /private-error-detail|secret-test-token/);
      return true;
    });
  }
});

test('year statistics and SVG distinguish unarchived dates from zero-count days', () => {
  assert.deepEqual(statistics(original), { total: 10, active: 2, best: 8, longest: 2 });
  const svg = renderYear(2024, original);
  assert.match(svg, /2024-01-03: 0 contributions/);
  assert.match(svg, /2024-01-04: not archived/);
  assert.match(svg, /2024-02-29: not archived/);
  assert.match(svg, /2024 · Archived contribution history/);
  assert.match(svg, /10 contributions · 2 active days/);
  assert.equal((svg.match(/<rect x=/g) ?? []).length, 372); // 366 days + card + 5 legend cells
});

test('offline generation restores data and displays expandable years from 2024 onward without changing profile text', async t => {
  const root = await fixture(t);
  const readme = '# Existing profile\n\n<!-- archived-contributions:start -->\nold\n<!-- archived-contributions:end -->\n\nSetup stays.\n';
  await writeFile(join(root, 'README.md'), readme);
  await saveYear(root, 2024, original);
  await saveYear(root, 2025, [{ date: '2025-01-01', count: 3 }]);
  await saveYear(root, 2023, [{ date: '2023-01-01', count: 2 }]);
  await rm(join(root, 'contributions', '2024.json'));
  await generate(root);
  const generated = await readFile(join(root, 'README.md'), 'utf8');
  assert.ok(generated.startsWith('# Existing profile\n'));
  assert.ok(generated.endsWith('\n\nSetup stays.\n'));
  assert.match(generated, /<details open>\n<summary>2025<\/summary>/);
  assert.match(generated, /<details>\n<summary>2024<\/summary>/);
  assert.ok(generated.indexOf('<summary>2025</summary>') < generated.indexOf('<summary>2024</summary>'));
  assert.equal((generated.match(/<details open>/g) ?? []).length, 1);
  assert.doesNotMatch(generated, /2023/);
  assert.match(generated, /assets\/contributions\/2024.svg/);
  assert.equal(await readFile(join(root, 'contributions', '2024.json'), 'utf8'), serialize(original));
  assert.deepEqual(await loadYear(root, 2023), [{ date: '2023-01-01', count: 2 }]);
  assert.match(await readFile(join(root, 'assets', 'contributions', '2023.svg'), 'utf8'), /2023 archived contribution history/);
  await generate(root);
  assert.equal(await readFile(join(root, 'README.md'), 'utf8'), generated);
});

test('an empty archive generates an honest placeholder without inventing contribution data', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'README.md'), '<!-- archived-contributions:start -->\n<!-- archived-contributions:end -->\n');
  await generate(root);
  assert.deepEqual(await archiveYears(root), []);
  assert.match(await readFile(join(root, 'assets', 'contributions', 'empty.svg'), 'utf8'), /No archived contribution history available from 2024 onward/);
});

test('an archive containing only older years displays a public-facing placeholder and preserves history', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'README.md'), '<!-- archived-contributions:start -->\n<!-- archived-contributions:end -->\n');
  const older = [{ date: '2023-01-01', count: 2 }];
  await saveYear(root, 2023, older);
  await generate(root);
  const readme = await readFile(join(root, 'README.md'), 'utf8');
  assert.match(readme, /assets\/contributions\/empty.svg/);
  assert.doesNotMatch(readme, /2023|<details/);
  const placeholder = await readFile(join(root, 'assets', 'contributions', 'empty.svg'), 'utf8');
  assert.match(placeholder, /No archived contribution history available from 2024 onward/);
  assert.doesNotMatch(placeholder, /npm|token|backup/i);
  assert.deepEqual(await loadYear(root, 2023), older);
});

test('missing or duplicated README markers fail instead of overwriting the profile', () => {
  for (const readme of ['# Profile', '<!-- archived-contributions:end --><!-- archived-contributions:start -->',
    '<!-- archived-contributions:start --><!-- archived-contributions:start --><!-- archived-contributions:end -->']) {
    assert.throws(() => replaceReadmeSection(readme, 'replacement'), /exactly one ordered pair/);
  }
});
