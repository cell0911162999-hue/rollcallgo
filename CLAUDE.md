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
- Director: sign in with a separate administrator account; manage classes, roster, contacts, attendance, schedules, and reports

## Requirements
1. Group interns by assigned classroom, e.g. Class 101.
2. Display missing-attendance classes first.
3. Show real-time attendance on the director dashboard.
4. Provide test mode isolated from official records.
5. Support Excel roster import with validation.
6. Allow configurable internship dates, holidays, and make-up days.
7. Require authentication for all director functions and enforce database RLS.
8. Only directors may access full contact information.
9. Use server-generated timestamps, not client timestamps.
10. Record attendance changes in an audit log.
11. Do not collect location. Check-in requires no GPS.
12. Never present a check-in as proof of identity or physical presence.
13. Store no real student information in source code.
14. Never commit passwords, service-role keys, or secrets.
15. Implement secure server-side operations for sensitive writes.
16. Use sample records only until real-data access has been reviewed.

## Intern Check-in (No Login)
Trust-based attendance; ease of use comes first. This replaces all earlier Google OAuth,
personal account, and sign-in code designs. Do not reintroduce them.
- No registration, login, password, email, or sign-in code for interns.
- Select class, then name, from dropdowns. Show only interns of the selected class.
- The browser may remember the last selected class and name. Treat it as a convenience only,
  never as a verified identity.
- No GPS or location permission. This replaces the earlier geofencing design. Do not reintroduce it.
- The backend validates the internship date and check-in window, and records server time.
- Default cutoff is 07:30 (director-adjustable). Self check-in closes at the cutoff.
- There is no "late" status. Statuses are: checked in, not checked in, leave, and absent.
  Absent is only ever set by the director, never inferred.
- Allow one official check-in record per person per day.
- After check-in, show a success message and the time of that check-in only.
- Do not offer attendance history or reveal anyone's existing status on the public side.
- Keep daily check-in to the fewest possible steps; a returning user should need one tap.
- Show distinct states for loading, sending, success, and network failure.
- Show success only after the server confirms. Retries must be idempotent and never create duplicates.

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
- Intern check-in fits one phone screen without scrolling. Returning users see only a greeting and
  the main button above the fold.
- Director: sticky attendance counters, collapsible class cards (incomplete classes first and expanded),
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
- Gamification must not compromise security, accuracy, or ease of use.

## Priorities
- P0: core attendance and security. P1: administrative efficiency and user experience.
  P2: gamification and commemorative features.

## Public Data and Anonymous Access
- Expose only consented names, class, and the minimum identifier needed to check in.
- Never expose phone, email, or attendance records publicly.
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
