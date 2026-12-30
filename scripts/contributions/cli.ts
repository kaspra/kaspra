import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { archiveYears, loadYear, saveYear, withArchiveLock } from './archive.ts';
import { discoverYears, fetchYear, object } from './github.ts';
import { generate } from './heatmap.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const HELP = `Local GitHub contribution archive

npm run fetch                   Fetch all missing historical years, then generate
npm run update                  Refresh all available and saved years, then generate
npm run fetch -- --year YYYY     Fetch one year only if not already archived
npm run update -- --year YYYY    Safely refresh one year
npm run generate                Regenerate SVGs and README offline

fetch/update require GITHUB_TOKEN (.env or environment).
Updates keep max(saved, observed) per date; snapshots are never added together.`;

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === '--help' || args.includes('--help')) {
    console.log(HELP);
    return;
  }
  if (!['fetch', 'update', 'generate'].includes(command)) throw new Error(HELP);
  let year: number | undefined;
  if (args.length) {
    if (command === 'generate' || args.length !== 2 || args[0] !== '--year' || !/^\d{4}$/.test(args[1])) {
      throw new Error(HELP);
    }
    year = Number(args[1]);
    if (year < 2008 || year > new Date().getUTCFullYear()) throw new Error('Year must be between 2008 and the current UTC year.');
  }
  await withArchiveLock(root, async () => {
    if (command !== 'generate') {
      const token = process.env.GITHUB_TOKEN?.trim();
      if (!token) throw new Error('Set GITHUB_TOKEN in .env or your environment. See README.md.');
      const config = object(JSON.parse(await readFile(join(root, 'package.json'), 'utf8')));
      const owner = object(config.contributionArchive).username;
      if (typeof owner !== 'string' || !owner) throw new Error('Set contributionArchive.username in package.json.');
      const available = await discoverYears(token, owner);
      const savedYears = await archiveYears(root);
      const years = year === undefined ? [...new Set([...available, ...savedYears])].sort((a, b) => a - b) : [year];
      for (const selected of years) {
        if (command === 'fetch' && (await loadYear(root, selected)).length) {
          console.log(`${selected}: already archived; use update to refresh.`);
          continue;
        }
        const observed = await fetchYear(token, selected);
        const result = await saveYear(root, selected, observed);
        console.log(`${selected}: saved ${result.days.length} dates; retained higher historical counts on ${result.retained} dates.`);
      }
    }
    await generate(root);
    console.log('Generated archived heatmaps and updated README.md.');
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Contribution archive failed.');
  process.exitCode = 1;
});
