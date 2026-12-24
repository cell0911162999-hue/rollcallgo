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
- Geolocation API for attendance verification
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
11. Verify GPS at check-in, including reported accuracy.
12. Never treat GPS as tamper-proof proof of physical presence.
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
- Request GPS position and accuracy when the check-in button is pressed.
- The backend validates internship date, check-in window, and location range, and records server time.
- Allow one official check-in record per person per day. Only exception: a location-issue record
  may be replaced by a later check-in within range on the same day; keep the original in the audit log.
- After check-in, show a success message and the time of that check-in only.
- Do not offer attendance history or reveal anyone's existing status on the public side.

- Keep daily check-in to the fewest possible steps; a returning user should need one tap.
- Show distinct states for locating, location failure, sending, success, and network failure.
- Show success only after the server confirms. Retries must be idempotent and never create duplicates.

## Geofencing
- Use the native Geolocation API only (no paid map APIs): enableHighAccuracy true, maximumAge 0,
  15-second timeout.
- Request location only when the user checks in or retries. Never track in the background.
- Compute distance with the Haversine formula. The backend always recomputes it.
- The director configures campus coordinates, radius, and accepted accuracy
  (initial test values: 150 m radius, 50 m accuracy).
- Never hard-code unverified campus coordinates. Official coordinates and radius require
  director confirmation and an on-site test.
- For low accuracy or positions near the boundary, offer a retry and a pending-review submission.
- Store only the verification result, distance, and accuracy. Do not retain precise coordinates.
- Support iOS Safari, Android Chrome, and the installed PWA. Direct in-app browser users to an
  external browser when location is unavailable.

## Gamification
- Theme: professional growth of teachers. Keep it mature and restrained; respect reduced motion.
- No individual rankings, no public lateness, and no penalty for approved leave.
- Achievements are local keepsakes on the device, clearly separated from official records.
  Never expose attendance history to support them.
- Gamification must not compromise security, accuracy, or ease of use.

## Priorities
- P0: core attendance and security. P1: administrative efficiency and user experience.
  P2: gamification and commemorative features.

## Public Data and Anonymous Access
- Expose only consented names, class, and the minimum identifier needed to check in.
- Never expose phone, email, location history, or attendance records publicly.
- Anonymous users must not read, insert, update, or delete table rows directly.
- Handle anonymous check-in through a restricted backend function with input validation,
  rate limiting, and duplicate prevention.
- Do not claim that GPS fully prevents checking in for someone else.
- Never put administrator passwords or secret keys in public code.

## Development Rules
- Build incrementally.
- Keep code modular and documented.
- Ensure mobile accessibility.
- Never bypass authentication or RLS.
- Do not alter unrelated repositories or local projects.
- Do not deploy real personal information in public assets.
