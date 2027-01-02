# KramOS

A browser-based daily planner built with React, Vite, Framer Motion, Lucide and Inter.

First visits open the landing page. Returning planners go directly to their work. Use [Welcome](http://127.0.0.1:5174/#welcome) to preview the first visit or [the storage guide](http://127.0.0.1:5174/#privacy) to review guest and account behavior. See the [public launch checklist](LAUNCH.md) before publishing.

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

Signed out, KramOS stores guest records in this browser. Anyone with the same browser profile can see them. Clearing site data can erase them.

On [KramOS](https://kramos.vercel.app), choose **Sign in**. Use Google when available or enter your email and type the one-time code in KramOS. Use the same verified email on every device to open your existing workspace. On your original device, choose **Import browser data** to copy your guest workspace into your account. This leaves the original guest data visible after signing out. Only import your own data. A new browser reads the account before allowing changes.

Cloud changes are batched as you type. Wait for **Synced** before leaving. Unsent edits are held in memory and can be lost if a tab closes. Active tabs check for updates every 20 seconds and on focus. Close the editor to receive updates, or select **Sync now** from the account menu. Separate edits merge by record ID. When two devices edit one record, review the conflict and download a backup before choosing a version. The request limit is 4,000,000 bytes per workspace including JSON overhead.

Download a backup before switching devices, browser profiles or domains. The JSON file contains personal information and journal text in plain text. Keep it private. The export includes task series, projects, goals, habits and check-ins, journal entries and drafts, notes, completed focus sessions and any saved display name. It excludes running timers.

To restore, close other KramOS tabs, select the JSON file in Profile and backups and review the counts. Restoring replaces the current workspace. KramOS requests a download of the previous data first. Check your browser’s downloads. If the app cannot open, the recovery screen may offer a raw data file for manual repair. This file has a different structure from a normal backup.

## Verify and publish

```sh
npm test
npm run build
npm run test:browser
```

The browser checks use installed Microsoft Edge via playwright-core, isolated browser profiles and temporary Vite previews. Screenshots go to `.checks/`. The cloud browser test uses local Postgres via PGlite and simulated Google and email providers. No email is sent. Vite alone runs guest mode.

Deploy the **repository root** with Vercel, including `api/cloud.mjs`. Set server-side `DATABASE_URL` and `NEON_AUTH_BASE_URL` through the Neon integration. Enable email sign-in on the same Neon branch and allow the exact production origin in Neon Auth. For another host, also set `KRAMOS_ORIGIN` to its HTTPS origin. The database role creates and owns the private `kramos.workspaces` table. Never put a database credential in a Vite public variable.

The API uses an HttpOnly session cookie and checks the active session on each sync. It scopes SQL to that user and rejects stale writes. Signed-in work is stored as readable JSON by the database service. It is not end-to-end encrypted. Keep separate backups and sign out on shared devices.

### Google sign-in

1. Configure the KramOS consent screen and a **Web application** OAuth client in [Google Auth Platform](https://console.cloud.google.com/auth/clients).
2. Add `https://kramos.vercel.app` under **Authorized JavaScript origins**. Set the public client ID as `GOOGLE_CLIENT_ID` for the inline button. KramOS uses this button when a session needs renewal with unsaved work in memory.
3. Configure the server web client described below for same-tab sign-in. The sign-in request uses only OpenID and email. It has a separate browser challenge and never grants Calendar access. KramOS checks the signed identity and opens the original workspace. Deploy after updating settings.
4. Without the server client, sign-in uses the inline button. Without either Google client, use the email code.

Google sign-in accepts verified Gmail and Google Workspace accounts. For a Google account backed by an external email provider, use an email code. Google sessions last up to 30 days and can be revoked with **Sign out**. Sign in once with each method using the same email to confirm that both show the same workspace.

### Google Calendar

Sign in, open **Calendar → Connect Google Calendar**, choose the same account and allow both read-only permissions. Selected calendars appear in Day, Week, Month, Today and the workspace calendar. Rescue My Day reserves busy time.

**Calendar → Google Calendar → Enable two-way sync** requests a separate Google grant. Complete verification and consent in the same tab within ten minutes. If it expires, [open Calendar settings](https://kramos.vercel.app/?calendar=setup#calendar) and try again. Look for **Two-way** beside Google Calendar. The account’s **Synced** label only confirms your KramOS workspace was saved.

KramOS writes only to your primary calendar. Existing tasks stay private until their title, color or schedule changes. New dated tasks become timed or all-day events. Changing a linked task updates its event. Removing its date or deleting it removes the event. Deleting a linked event in Google also deletes its KramOS task. Inbox items, notes, journals, checklists, priorities and completion status stay out of Google.

The time zone at opt-in is used for synced task times across devices. Weekly repeats use Google recurrence rules. Personal Google events can be edited or deleted directly, one occurrence at a time. Use Google for invitations, secondary calendars and special event types. Changes to linked events that KramOS cannot represent, such as a multi-day all-day task or a monthly repeat rule, need review in Google.

After a task save, on return and every minute while active, KramOS compares the saved workspace and the linked Google events. Open **Google Calendar → Sync now** to retry. Conflicting edits require a choice. If the browser closes before an update finishes, reconciliation resumes next time. **Disconnect** removes the connection and mapping across devices and leaves existing tasks and events in place.

1. Enable Google Calendar API in the Google Cloud project. In Testing, add the approved test accounts. Google may require [reconnection after seven days](https://developers.google.com/identity/protocols/oauth2#expiration).
2. Create a separate web OAuth client. Register the exact production redirect URI `https://kramos.vercel.app/api/cloud` (or your own KRAMOS_ORIGIN plus `/api/cloud`). Request `calendar.calendarlist.readonly`, `calendar.events.readonly`, OpenID and email. Two-way sync additionally uses [calendar.events.owned](https://developers.google.com/workspace/calendar/api/auth).
3. Configure server-only `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET` and `KRAMOS_CALENDAR_KEY` (32 random bytes encoded as base64) in the production environment and redeploy. Keep that key stable. The server encrypts tokens and sync metadata in `kramos.calendar_links`. Only explicitly linked task fields round-trip through the workspace. Other events are displayed on demand.

## Code map

- `src/main.jsx` starts storage migration and loads `src/Workspace.jsx`, which owns routes and updates shared records.
- `src/data.js` keeps React state and browser storage in sync. `src/backup.mjs` validates restore files and rolls back failed writes.
- `src/today.mjs`, `src/rescue.mjs` and `src/repeat.mjs` contain the scheduling logic. A recurring task uses a template plus individual exceptions.
- `src/ui.jsx` holds shared controls and navigation. `src/Tools.jsx` contains workspace search and backup controls.
