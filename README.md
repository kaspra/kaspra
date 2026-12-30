# Praveen — Full-Stack Developer & Aspiring Machine Learning Engineer

I’m a full-stack developer passionate about building **scalable, user-focused web applications** and exploring the potential of **machine learning** to create intelligent solutions. I enjoy taking projects from concept to **deployment**, combining clean code with modern technologies.

---

## Technical Expertise

- **Frontend & UI:** React, Next.js, Tailwind CSS  
- **Backend & APIs:** Node.js, TypeScript, REST  
- **Databases:** MongoDB, PostgreSQL, Supabase  
- **Deployment & DevOps:** Vercel, Docker, CI/CD workflows
- **Version Control:** Git & GitHub  
- **Machine Learning:** Studying core ML concepts, algorithms, and applications  

---

## What Drives Me

Continuous learning, building **meaningful solutions**, and exploring intelligent systems with ML while delivering **high-quality, production-ready applications**.

---

## Tech Stack

<p align="left">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" />
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=next.js&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" />
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" />
  <img alt="Git" src="https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white" />
  <img alt="Python" src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" />
</p>

---

## Archived Contribution History

An independent archive of my genuine GitHub daily contribution counts, including private and internal contributions that GitHub made available when backed up. These heatmaps show **archived history**, not GitHub's live contribution graph. Daily counts are preserved locally even if repository access is later revoked.

<!-- archived-contributions:start -->

### 2026

![2026 archived contribution history](assets/contributions/2026.svg)

### 2025

![2025 archived contribution history](assets/contributions/2025.svg)

### 2024

![2024 archived contribution history](assets/contributions/2024.svg)

### 2023

![2023 archived contribution history](assets/contributions/2023.svg)

### 2022

![2022 archived contribution history](assets/contributions/2022.svg)

### 2021

![2021 archived contribution history](assets/contributions/2021.svg)

<!-- archived-contributions:end -->

<details>
<summary>Local contribution backup: setup, commands, and preservation rules</summary>

### Setup

Requires **Node.js 24 or newer**. Run commands from this repository's root. The TypeScript scripts run directly with Node; there are no runtime dependencies, scheduled jobs, or GitHub Actions.

1. Install the development tools with `npm ci`.
2. Confirm `contributionArchive.username` in `package.json` is your account (`kaspra` for this profile). The CLI verifies that the token belongs to this account to avoid mixing different people's calendars. Keep this account setting fixed once you start an archive.
3. On your GitHub profile, enable **Contribution settings → Private contributions** to expose anonymized private/internal activity counts. Check that the profile shows the private contribution counts you expect before backing up.
4. Create a **personal access token (classic)** with **`read:user`**. GitHub documents this scope for private/internal contributions in `ContributionsCollection`. These queries need aggregate account contributions, not repository contents; `repo`, `read:org`, and write scopes are not requested by this tool. Organization policy may restrict token access or the history GitHub exposes.
5. For organizations using SAML SSO, authorize the token for each relevant organization using **Configure SSO** in your token settings. Any applicable organization/enterprise access policy still applies.
6. Copy `.env.example` to `.env` and set the token:

   ```dotenv
   GITHUB_TOKEN=your_personal_access_token
   ```

   Alternatively, supply `GITHUB_TOKEN` through your shell's environment. `.env` and local recovery snapshots are gitignored. Never put a real token in tracked files.

### Manual commands

```sh
# First backup: discover every available contribution year and fetch missing years.
npm run fetch

# Refresh all reported AND already-archived years, preserving higher saved counts.
npm run update

# Fetch a single missing year, or safely refresh an existing year.
npm run fetch -- --year 2024
npm run update -- --year 2024

# Rebuild every heatmap and the README image list offline, without a token.
npm run generate

# Command reference and local verification.
npm run fetch -- --help
npm run typecheck
npm test
```

`fetch` skips years already saved; use `update` to refresh the current year or incorporate delayed GitHub activity. Both commands automatically regenerate all SVGs and the README image list after a successful run. There is no background execution. If a later year fails, earlier successfully saved years remain safe; rerun the command, or run `generate` to display the data already saved.

After backing up, manually commit and push `contributions/*.json`, `assets/contributions/`, and `README.md` to publish the archive on this GitHub profile. The tool never creates commits or pushes anything. The first real year-wise heatmaps appear after your first authenticated fetch; the initial placeholder contains no contribution data.

### Data and file layout

```text
scripts/contributions/
  cli.ts             # Local fetch, update, and generate commands
  github.ts          # Aggregate-only GitHub GraphQL queries
  archive.ts         # Validation, monotonic merge, and safe storage
  heatmap.ts         # Offline SVG statistics and README rendering
  archive.test.ts    # Preservation, API, and generation checks
contributions/
  YYYY.json          # One sorted record per day: { "date": "YYYY-MM-DD", "count": N }
  .history/YYYY/     # Immutable local recovery versions (gitignored)
assets/contributions/
  YYYY.svg           # Generated, clearly labeled yearly archive heatmap
```

Each year's JSON is an array containing **only dates and nonnegative integer counts**, including zero-count days. No repository names, organization names, company source code, commit messages, or contribution details are queried or stored. The only extra API fields requested are the authenticated login (an in-memory account check) and available contribution years (in-memory discovery). Raw API responses and API error payloads are never written to disk or printed.

The GraphQL calendar query requests only `contributionCalendar.weeks.contributionDays { date contributionCount }`. Each request covers January 1 through December 31 for one historical year, or through the current UTC instant for the current year. Discovery includes all years returned by `contributionYears`, the current year, and locally saved years. Leap days are retained. Missing dates, duplicates, invalid counts, and GraphQL responses containing errors are rejected before saving that year's response.

### Preservation rules and limits

- **Never sum snapshots.** Dates are unique keys when merging; the saved daily count is `max(previously saved, newly observed)`. Repeated fetches are idempotent, and lower counts after access loss cannot erase higher archived counts. Missing years/dates are never deleted by an update.
- **Historical high-water marks.** Every retained count was observed from GitHub. The resulting archive combines the highest observed count for each day and may not equal any single live calendar snapshot. It intentionally preserves earlier observations even if GitHub later revises counts downward.
- **Aggregate-only limits.** If access loss reduces a day's visible count and GitHub later reports other activity on that same day, the tool cannot distinguish overlapping contributions. It keeps the larger total rather than guessing or adding counts, so it can undercount such changes. Private contributions are already part of the returned daily calendar; no separate restricted-contribution total is added.
- **Back up while access exists.** Already-saved counts survive access revocation without contacting GitHub. Contributions that GitHub no longer exposes and that were never backed up cannot be recovered. A successful API call does not prove all private organizations were included: compare the first backup against the private activity visible on your profile while you still have access.
- **Safe local writes.** An exclusive lock prevents overlapping CLI runs. Year files are replaced atomically only after validated local recovery snapshots have been written and synced. Immutable snapshots are created exclusively, checked against their content hashes when read, and reused for identical data. Updates and offline generation merge these snapshots back in, recovering missing or accidentally lowered year files. Existing malformed archives cause a failure instead of being overwritten.
- **Recovery.** Keep the yearly JSON files in your own Git repository and/or independent storage. The gitignored `.history` directory provides additional recovery on this computer; copy it separately if desired. If a JSON file is corrupt, restore it from Git or a valid snapshot in `.history/YYYY/`, then run `npm run generate`. After an interrupted process, remove `.contributions.lock` only when no archive command is running. To recover a missing year file, `generate` can rebuild it from local snapshots. Losing both the portable files and local snapshots requires restoring an external backup.
- **Year-wise statistics.** SVGs show archived total contributions, active days, best daily count, and longest streak within that year. Unarchived/future days are white, distinct from recorded zero days. Color intensity is relative to that year's highest archived daily count. The README's marked image section is regenerated newest-year first; other profile text is preserved.

The archive is a separate visualization. It makes no changes to GitHub's native contribution graph and does not manufacture commits or contributions.

### GitHub references

- [GraphQL contribution objects and scopes](https://docs.github.com/en/graphql/reference/objects#contributionscollection)
- [GraphQL authentication](https://docs.github.com/en/graphql/guides/forming-calls-with-graphql)
- [Private contribution visibility](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/manage-visibility-settings-for-private-contributions-and-achievements)
- [Authorize a token for SAML SSO](https://docs.github.com/en/authentication/authenticating-with-single-sign-on/authorizing-a-personal-access-token-for-use-with-single-sign-on)

</details>
