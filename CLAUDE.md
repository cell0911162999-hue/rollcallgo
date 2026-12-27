# RollCall GO! — Project Instructions

## Project
A mobile-first attendance management system for bilingual teaching interns in Taiwan.

Internship period: 2027-03-15 to 2027-04-02.
Timezone: Asia/Taipei.
Language: Traditional Chinese (Taiwan).
School: Taipei Municipal Minzu Elementary School (configurable).

## Technology
- React, TypeScript, Vite
- GitHub Pages for frontend hosting
- Supabase for Authentication, PostgreSQL, and Realtime
- Excel import/export

## Roles
- Intern: check in without an account (select class and name). No access to attendance history.
- Director: all directors share one password, with no account name, roles, or device activation; manage classes, roster, attendance, schedules, reports,
  and data retention

## Requirements
1. Group interns by assigned classroom, e.g. Class 101.
2. Display missing-attendance classes first.
3. Show real-time attendance on the director dashboard.
4. Provide test mode isolated from official records.
5. Support Excel roster import with validation.
6. Allow configurable internship dates, holidays, and make-up days.
7. Require authentication for all director functions and enforce database RLS.
8. Collect no contact information. Interns already have separate contact channels.
9. Use server-generated timestamps, not client timestamps.
10. Record attendance changes in an audit log.
11. Do not collect location. Check-in requires no GPS.
12. Never present a check-in as proof of identity or physical presence.
13. Store no real student information in source code, static files, or public test output.
14. Never commit passwords, service-role keys, or secrets.
15. Implement secure server-side operations for sensitive writes.
16. Use sample records only until real-data access has been reviewed.

## Backend Connection
- The build picks one backend: prototype (mock, fictional data) without environment variables, or Supabase with them.
  Never mix them, and never bundle mock data into a connected build.
- Anonymous requests go only through the public-api Edge Function. anon has no table or function privileges, and
  service_role may only execute the public_* functions.
- The front end may contain only the project URL and the publishable key. The build rejects secret keys.
- A 4xx response means not accepted. No response or a 5xx means unknown: ask the user to retry with the same request id.
- Test and official data live in separate Supabase projects, labelled by app_environment.
- Interns who do not consent to a public name are listed under an agreed alias. People with the same name in one
  class are told apart by a note after the name.
- Follow docs/supabase-setup.md. Test against a local Supabase before touching any cloud project.

## Privacy by Design and Data Minimization
RollCall GO! has no contact-management function. This replaces every earlier contact feature. Do not reintroduce them.
- Never collect phone numbers, LINE IDs, emails, student numbers, photos, addresses, universities, location,
  device fingerprints, emergency contacts, or detailed leave reasons. Add no ads, analytics, or trackers.
- Roster fields: system-generated id, name, class, active status (stored as a from/until date pair so that
  past expected headcounts stay correct). Nothing else.
- Attendance fields: id, intern id, date, check-in time, status, source (self or manual), created/updated time.
- Moods are stored only as daily counts per score, and messages without author or time. Never link either to a person.
- Change reasons are picked from a fixed list, never free text, so sensitive details cannot be entered.
- Audit entries keep operator, time, item, and reason, with the internal id only. Never store names in the audit log.
- The Excel template has exactly two columns: 實習班級 and 姓名. Ignore all other columns; never read, send, or store them.
- Reports contain no data beyond the fields above.
- After the internship ends: check-in and the public name list stop automatically. The director can export, archive
  (read-only, reversible), and then delete. Deletion requires archiving, a backup confirmation, and typed confirmation.
- Never set an automatic deletion date. The director decides the retention period.
- Never remove data or columns from a live database without the director's explicit approval.
  Follow docs/data-minimization-migration.md.

## Director Sign-in
Simplicity was the director's explicit choice. Do not reintroduce emails, per-person accounts, device activation, or codes.
- One shared password for all directors, at least 8 characters. It is held by Supabase Auth, never in code or the repo.
- The front end uses one fixed internal account id; it is not a real mailbox and protects nothing by itself.
- Changing the password in settings signs out every other device at once.
- The audit log records "主任" only; it cannot tell which director acted.

## Intern Check-in (No Login)
Trust-based attendance; ease of use comes first. This replaces all earlier Google OAuth,
personal account, and sign-in code designs. Do not reintroduce them.
- No registration, login, password, email, or sign-in code for interns.
- Select class, then name, from dropdowns. Show only interns of the selected class.
- The browser may remember the last selected class and name. Treat it as a convenience only,
  never as a verified identity.
- No GPS or location permission. This replaces the earlier geofencing design. Do not reintroduce it.
- The backend validates the internship date and records server time.
- Check-in is open all day on internship days. There is no opening time and no daily cutoff.
  This replaces the earlier 07:30 cutoff. Do not reintroduce it.
- There is no "late" status. Statuses are: checked in, not checked in, leave, and absent.
  Absent is only ever set by the director, never inferred.
- Allow one official check-in record per person per day.
- After check-in, switch to a completion screen: check icon, 簽到成功, date and time, name, DAY X / N, the day's humorous
  quote, a thin progress line with overall completion, this phone's check-in count, days left, and a link to the day's card.
  The completion screen, the seed picker, and the garden each fit one phone screen without scrolling.
- The journey and garden pages have a 返回 button. Going back restores the same completion screen, kept in memory only and never
  written to the device.
- Do not offer attendance history or reveal anyone's existing status on the public side.
- Keep daily check-in to the fewest possible steps; a returning user should need one tap.
- Show distinct states for loading, sending, success, and network failure.
- Show success only after the server confirms. Retries must be idempotent and never create duplicates.

## Mood and Encouragement Wall
Optional steps on the completion screen, shown one at a time after 簽到成功. Never required, never before check-in.
- Mood: five minimal faces from positive to negative (很好, 不錯, 普通, 有點累, 不太好 = 5 to 1), each with its own color
  and text label. Do not reuse the attendance status red, green, and blue.
- The director sees only the daily average and response count, and no average below 3 responses.
  Never show individual moods, rankings, or use moods for evaluation.
- Message: up to 60 characters, one per person per day, anonymous. The day's wall appears only after sending one.
- The request id of today's check-in is the only credential for both. Block contact details and links.
  The director can remove a message; the audit log never keeps its text.

## Radical Simplicity (UI Standard)
Every element needs a clear function. If removing it does not hurt operation, understanding, or safety, remove it.
Use progressive disclosure: show the primary task first and reveal details on demand.
- Intern home has one task, checking in. Show only: brand name, date, time (to the minute), name, class,
  a quiet 變更身分 link, the 我到校了 button, and the privacy notice link. Class and name menus appear only on first use.
  No subtitle, greeting, instructions, progress card, quote, badges, or decorative icons there.
- Director home has one task, knowing attendance. Show date, large checked-in and not-checked-in numbers, a thin
  progress bar, expected count and completion rate, and class rows sorted by missing count. Names appear when a class
  is opened. Show leave and absent counts only when non-zero.
- Today's mood average and messages sit below the class rows, and only when someone has responded.
- Manual entry, leave, absence, and change history live in the per-person sheet.
- Every director page shows its key information on one phone screen. Classes are two-column tiles, people sit side by side
  on one line per class, records show one day at a time, and settings are one-line rows that open a panel.
  Long lists may scroll only when there are more classes or people than fit.
- Bottom navigation: 總覽, 名冊, 紀錄. Settings open from the gear icon at the top right.
- Colors: primary #164E63, background #FAFAF9, text #202C2D, secondary text #64748B, checked in #16803C,
  not checked in #C62828, leave #2563EB, absent #64748B.
- System fonts, 8px spacing, generous whitespace, moderate radius. No gradients, glass effects, heavy shadows,
  decorative illustrations, nested cards, or excess borders and colored tags.
- Never trade away contrast, touch target size, or the prototype label.

## Mobile-first (Core Standard)
Phones are the primary device for both interns and the director. The director must be able to run
daily attendance entirely from a phone.
- Design portrait phone layouts first, then extend to landscape, tablet, and desktop.
  Never ship a shrunken desktop layout to phones.
- Support iOS Safari, Android Chrome, the LINE in-app browser, and the installed PWA.
  Do not force PWA installation or leaving LINE unless a real incompatibility occurs.
- Verify at 320, 375, 390, 393, 414, 430, 768, 1024, and 1440 CSS px with no unnecessary horizontal scroll.
- Touch targets are at least 44x44 CSS px; the main check-in button is 56-64 px tall.
- Form text is at least 16 px. Never disable user zoom. Never depend on hover.
- Intern check-in fits one phone screen without scrolling.
- Director: sticky attendance counters, collapsible class rows (incomplete classes first),
  bottom sheet for per-person actions, bottom navigation (side navigation on desktop).
- Live updates must not reorder, collapse, or interrupt what the director is doing.
- Status colors: checked in green, not checked in red, leave blue, absent grey. Always pair color with
  an icon and text. Meet WCAG AA contrast; support screen readers and keyboards.
- Respect safe-area insets and use dvh/svh. Fixed elements must not cover forms or primary buttons.
- Never cache attendance data in the service worker, and never show success while offline.
- Keep the check-in bundle small; load director code on demand.
- Report emulated tests as emulated. Never claim physical-device testing that was not done.

## Gamification
- Theme: professional growth of teachers. Keep it mature and restrained; respect reduced motion.
- No individual rankings and no penalty for approved leave.
- Achievements are local keepsakes on the device, clearly separated from official records.
  Never expose attendance history to support them.
- One card per internship day. Today's card opens only after the server confirms the check-in; past days are always
  open, so leave or absence never leaves a visible gap.
- Humorous quotes (src/domain/quotes.ts) use Taiwanese teacher-education humor, never preachy. Selection order: specific date,
  schedule milestone, general list. Every quote comes from the director's own lists; never write new ones. The day's card shows
  the same quote as the completion screen. The same intern sees the same quote all day, and only after a confirmed check-in.
- Overall completion follows the valid internship days. The personal count comes from this device and is labelled as such;
  never read it from official attendance.
- A successful check-in plays a short synthesized chime and a light vibration, never before confirmation. The sound
  can be turned off on the journey page. iOS browsers do not support web vibration.
- Gamification must not compromise security, accuracy, or ease of use.

## Our Little Garden (P2, in development)
Each intern may choose one of eight flowers; a confirmed check-in waters it. Everyone's flowers bloom on the last day.
- Status: art approved; backend and screens done, off by default. The director turns it on in settings (garden_enabled).
  The art preview at #/garden-preview stays in the prototype build only.
- The completion screen asks for the garden only after 簽到成功, and shows nothing when it is off or fails.
- Garden calls are separate from check-in. The credential is today's check-in request id, or a read-only token for the shared
  garden. Never accept an intern id.
- Shared content is limited to flower species, published in batches of at least 3 people, and one milestone computed
  through yesterday. No anonymous Realtime; poll instead.
- Always optional and after 簽到成功. It never delays, blocks, or changes attendance, and never appears on the intern home.
- The garden is the only place where decorative illustrations are allowed. Director pages stay minimal.
- The shared garden follows the internship calendar. It never shows names, classes, headcounts, who checked in, or gaps.
  No withering, rankings, streaks, or everyone-is-here messages.
- Original inline SVG only: no emoji, external images, or animation libraries. Respect reduced motion.
- The keepsake image is made in the browser and holds only the garden, school, and dates.

## Priorities
- P0: core attendance and security. P1: administrative efficiency and user experience.
  P2: gamification and commemorative features.

## Public Data and Anonymous Access
- Expose only name, class, and the minimum identifier needed to check in, and only while the director has the
  public name list switched on. It is off by default in the database; obtain consent before enabling it.
- Never expose attendance records, change history, or reasons publicly.
- Anonymous users must not read, insert, update, or delete table rows directly.
- Handle anonymous check-in through a restricted backend function with input validation,
  rate limiting, and duplicate prevention.
- Do not claim the system prevents checking in for someone else.
- Never put administrator passwords or secret keys in public code.

## Development Rules
- Build incrementally.
- Keep code modular and documented.
- Ensure mobile accessibility.
- Never bypass authentication or RLS.
- Do not alter unrelated repositories or local projects.
- Do not deploy real personal information in public assets.
