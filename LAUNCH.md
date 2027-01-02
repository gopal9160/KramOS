# KramOS public launch checklist

## Operating the account and support pages

The server uses its existing Neon database connection and NEON_PROJECT_ID. Before deletion it checks the connected project, login deletion privilege and session and account foreign keys. No Neon management key is required. Test deletion with a disposable account on a staging branch matching the production schema. Include both email and Google logins. Verify stale sessions cannot restore content, the Calendar connection is revoked and existing Google events remain.

Set KRAMOS_SUPPORT_EMAIL privately on the server at release time. Use the exact verified email of the operator. Keep the value out of client builds and source control. The inbox is hidden and server access is denied when unset. After a fresh sign-in, use Settings → Support inbox → Open inbox. Review the oldest 50 requests, reply privately if requested and close each resolved request. Closing permanently removes its message and reply address. Check daily. No email is forwarded automatically.

Before release confirm the contact form and inbox work together on the deployed domain, review provider retention and recheck the legal pages for any changes since January 2.

## Before inviting strangers

- [ ] **Verify Google access from outside the project.** Check the audience and verification status of both clients. Use a Google account that is neither an owner nor a listed tester. Try sign-in, read-only Calendar access, two-way access, denial and disconnect separately. If access is still limited, label Calendar as a private beta or hide its connect button. See [Google’s audience guidance](https://support.google.com/cloud/answer/15549945?hl=en).
- [ ] **Publish a contact route.** Put a monitored address or private support form in the footer and account panel. Send a request from outside the team and reply. Ask for browser, device and steps to reproduce. Never ask for a verification code or a full workspace backup.
- [ ] **Publish accurate policy pages.** The current storage guide explains the product. Add reviewed privacy and terms pages with stable public URLs, who runs KramOS, contact details, providers, Google data use, retention, deletion and an effective date. Link them from sign-up and the footer.
- [ ] **Offer an account deletion route.** Verify identity, offer export, explain what stays on the device, and test removal of workspace, login, sessions and calendar credentials. Make sure deletion does not remove unrelated Google events. Document retention of backup copies.
- [ ] **Prove recovery.** In a separate environment restore a database backup, open an account and check its tasks, journal drafts, challenge totals and calendar connection. Document who can perform recovery and how to roll back a failed deployment. Test client export and restore separately.
- [ ] **Test the production origin.** Confirm HTTPS, redirect URLs and sign-in email delivery on the final domain. Test from a phone on mobile data and a computer without the development machine’s custom network settings. A local Vite preview cannot verify production authentication.

## First five minutes

- [ ] In a fresh profile, try the Rescue example. Continue as a guest and confirm no demo data was copied. Add one task, reload and reopen the base URL.
- [ ] Sign up later using the same browser. Check the account email, choose Import browser data, wait for Synced, and verify the task on a second device. Sign out and verify which guest records remain visible. Repeat with a different account to check isolation.
- [ ] Complete a recurring task, undo it and finish a linked timer. Verify each target increments once. Confirm an interrupted timer adds nothing. Check yesterday’s report after midnight.
- [ ] Use a disposable calendar. Check midnight, timezone changes, all-day events, recurring exceptions and edits on both devices. Test a conflict before enabling two-way sync widely.
- [ ] Try a rejected sign-in, expired code, blocked cookies, unavailable browser storage, offline edits, a full account and two conflicting tabs. Each case should give a useful recovery action.

## Final polish

- [ ] Test iOS Safari and Android Chrome with the keyboard open. Check keyboard navigation, visible focus, accessible labels, zoom, high contrast and reduced motion. Browser width simulations only cover layout.
- [ ] Share the public URL in a private draft. Check the title, image and description. Use a stable absolute image URL on the final domain. Check the favicon and home-screen icon. Do not put personal workspace data in previews.
- [ ] Check a slow first visit. Split the landing page from the full planner bundle if loading is slow. Check oversized photo errors and confirm a cancelled upload preserves the prior photo.
- [ ] Verify quotas, email delivery limits, API failure alerts and database capacity. Keep task text, journals, photos, credentials and calendar details out of diagnostics.
- [ ] Invite five people to try a day without instructions. Watch where they hesitate. Ask whether they know where their work is saved and how to get it back. Fix repeated points of confusion before promoting on X.
