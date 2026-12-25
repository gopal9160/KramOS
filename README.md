# KramOS

A browser-based daily planner built with React, Vite, Framer Motion, Lucide and Inter.

## Run locally

Use Node 22 and npm. On Windows, use `npm.cmd` if PowerShell blocks npm scripts.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open [Today](http://127.0.0.1:5174/#today). Keep the protocol, hostname, browser profile and port consistent to access the same local data.

## Daily workflow

- **Today** suggests an available task using scheduled times, dependencies, deadlines and priority. Rescue My Day previews a revised schedule before applying it.
- **Quick entry** opens with Alt+N. Try `Review draft tomorrow at 2pm for 45m !1`. The suffixes `!1`, `!2` and `!3` mean high, normal and low priority. Use Keep full title to preserve the literal text.
- **Search** opens with Ctrl+K or Command+K. Find pages, tasks, projects, goals, habits, notes and journal entries. Use the arrow keys and Enter to choose a result, or Escape to close.
- **Calendar** opens in Day view. Drag to move a time block, resize it to adjust the duration, or edit an occurrence separately from its repeating series.
- **Focus** stores a timer end time across reloads. **Insights** shows seven days of totals and 13 weeks of activity. Select a square for the daily breakdown. Its shade reflects completed tasks, habit check-ins and one point for a day with finished focus time.
- **Journal** saves as you write. Profile and backups is available from the sidebar or the initial at the top of the mobile layout.

## Data and recovery

KramOS uses localStorage. No account, server database or automatic cross-device sync is configured. Anyone using the same browser profile can view the workspace. Clearing site data or closing a private browsing session can erase it.

Download a backup before switching devices, browser profiles or domains. The JSON file contains personal information and journal text in plain text. Keep it private. The export includes task series, projects, goals, habits and check-ins, journal entries and drafts, notes, completed focus sessions and any saved display name. It excludes running timers.

To restore, close other KramOS tabs, select the JSON file in Profile and backups and review the counts. Restoring replaces the current workspace. KramOS requests a download of the previous data first. Check your browser’s downloads. If the app cannot open, the recovery screen may offer a raw data file for manual repair. This file has a different structure from a normal backup.

## Verify and publish

```sh
npm test
npm run build
npm run test:browser
```

The browser checks use installed Microsoft Edge via playwright-core, isolated browser profiles and temporary Vite previews. Screenshots go to `.checks/`. Publish the built `dist/` directory to an HTTPS static host at its root. Hash routes require no server rewrites. Verify on the intended production origin before discarding any previous backups.

## Code map

- `src/main.jsx` starts storage migration and loads `src/Workspace.jsx`, which owns routes and updates shared records.
- `src/data.js` keeps React state and browser storage in sync. `src/backup.mjs` validates restore files and rolls back failed writes.
- `src/today.mjs`, `src/rescue.mjs` and `src/repeat.mjs` contain the scheduling logic. A recurring task uses a template plus individual exceptions.
- `src/ui.jsx` holds shared controls and navigation. `src/Tools.jsx` contains workspace search and backup controls.
