import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { archiveYears, atomicWrite, datesInYear, loadYear, saveYear, type Day } from './archive.ts';

const START = '<!-- archived-contributions:start -->';
const END = '<!-- archived-contributions:end -->';
const FIRST_DISPLAY_YEAR = 2024;
const COLORS = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function statistics(days: Day[]) {
  let total = 0;
  let active = 0;
  let best = 0;
  let streak = 0;
  let longest = 0;
  for (const day of days) {
    total += day.count;
    best = Math.max(best, day.count);
    if (day.count > 0) {
      active++;
      streak++;
      longest = Math.max(longest, streak);
    } else {
      streak = 0;
    }
  }
  return { total, active, best, longest };
}

export function renderYear(year: number, days: Day[]): string {
  const stats = statistics(days);
  const counts = new Map(days.map(day => [day.date, day.count]));
  const offset = new Date(`${year}-01-01T00:00:00Z`).getUTCDay();
  const body: string[] = [];
  for (const [index, date] of datesInYear(year).entries()) {
    const count = counts.get(date);
    const x = 55 + Math.floor((index + offset) / 7) * 13;
    const y = 88 + ((index + offset) % 7) * 13;
    const level = count === undefined || count === 0 ? 0 : Math.max(1, Math.ceil(count / stats.best * 4));
    if (date.endsWith('-01')) {
      body.push(`<text x="${x}" y="78">${MONTHS[Number(date.slice(5, 7)) - 1]}</text>`);
    }
    body.push(`<rect x="${x}" y="${y}" width="10" height="10" rx="2" fill="${count === undefined ? '#ffffff' : COLORS[level]}" stroke="#d0d7de" stroke-width="0.5"><title>${date}: ${count === undefined ? 'not archived' : `${count} contributions`}</title></rect>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="250" viewBox="0 0 780 250" role="img" aria-labelledby="title description">
<title id="title">${year} archived contribution history</title>
<desc id="description">${stats.total} archived contributions; ${stats.active} active days; best day ${stats.best}; longest within-year streak ${stats.longest} days. Highest observed daily counts, not the live GitHub graph. Dates through ${days.at(-1)!.date}.</desc>
<style>text{font:11px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;fill:#57606a}.heading{font-size:18px;font-weight:600;fill:#24292f}.summary{font-size:12px}</style>
<rect x="0.5" y="0.5" width="779" height="249" rx="8" fill="#ffffff" stroke="#d0d7de"/>
<text class="heading" x="20" y="30">${year} · Archived contribution history</text>
<text class="summary" x="20" y="53">${stats.total} contributions · ${stats.active} active days · Best day: ${stats.best} · Longest streak: ${stats.longest} days</text>
<text x="20" y="113">Mon</text><text x="20" y="139">Wed</text><text x="20" y="165">Fri</text>
${body.join('\n')}
<text x="20" y="205">Highest observed counts · Archived through ${days.at(-1)!.date} · White cells: not archived</text>
<text x="20" y="230">Independent archive; may differ from GitHub's live contribution graph.</text>
<text x="595" y="230">Less</text>
${COLORS.map((color, index) => `<rect x="${625 + index * 15}" y="220" width="10" height="10" rx="2" fill="${color}"/>`).join('')}
<text x="705" y="230">More</text>
</svg>\n`;
}

function emptyHeatmap(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="100" viewBox="0 0 780 100" role="img" aria-labelledby="title description">
<title id="title">Archived contribution history — no years to display</title>
<desc id="description">Year-wise archived contribution history from ${FIRST_DISPLAY_YEAR} onward.</desc>
<rect x="0.5" y="0.5" width="779" height="99" rx="8" fill="#ffffff" stroke="#d0d7de"/>
<text x="20" y="35" font-family="sans-serif" font-size="18" fill="#24292f">Archived contribution history</text>
<text x="20" y="65" font-family="sans-serif" font-size="13" fill="#57606a">No archived contribution history available from ${FIRST_DISPLAY_YEAR} onward.</text>
</svg>\n`;
}

export function replaceReadmeSection(readme: string, content: string): string {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start || readme.indexOf(START, start + START.length) >= 0 ||
      readme.indexOf(END, end + END.length) >= 0) {
    throw new Error('README.md must contain exactly one ordered pair of archived-contributions markers.');
  }
  return `${readme.slice(0, start + START.length)}\n\n${content}\n\n${readme.slice(end)}`;
}

/** Offline: all statistics and images are derived only from locally saved counts. */
export async function generate(root: string): Promise<void> {
  const readmePath = join(root, 'README.md');
  const readme = await readFile(readmePath, 'utf8');
  // Check markers before writing generated assets.
  replaceReadmeSection(readme, '');
  const years = (await archiveYears(root)).reverse();
  const sections: string[] = [];
  for (const year of years) {
    const days = await loadYear(root, year);
    if (!days.length) throw new Error(`No valid archived records for ${year}.`);
    // Also restores a missing/lowered portable file from immutable local snapshots.
    await saveYear(root, year, days);
    await atomicWrite(join(root, 'assets', 'contributions', `${year}.svg`), renderYear(year, days));
    if (year >= FIRST_DISPLAY_YEAR) {
      sections.push(`<details${sections.length === 0 ? ' open' : ''}>\n<summary>${year}</summary>\n\n![${year} archived contribution history](assets/contributions/${year}.svg)\n\n</details>`);
    }
  }
  if (!sections.length) {
    await atomicWrite(join(root, 'assets', 'contributions', 'empty.svg'), emptyHeatmap());
    sections.push('![Archived contribution history — no years to display](assets/contributions/empty.svg)');
  }
  await atomicWrite(readmePath, replaceReadmeSection(readme, sections.join('\n\n')));
}
