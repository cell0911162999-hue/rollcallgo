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
- Intern: sign in, check own attendance, request correction
- Director: manage classes, roster, contacts, attendance, schedules, and reports

## Requirements
1. Group interns by assigned classroom, e.g. Class 101.
2. Display missing-attendance classes first.
3. Show real-time attendance on the director dashboard.
4. Provide test mode isolated from official records.
5. Support Excel roster import with validation.
6. Allow configurable internship dates, holidays, and make-up days.
7. Require authentication and enforce database RLS.
8. Only directors may access full contact information.
9. Use server-generated timestamps, not client timestamps.
10. Record attendance changes in an audit log.
11. Verify GPS at check-in, including reported accuracy.
12. Never treat GPS as tamper-proof proof of physical presence.
13. Store no real student information in source code.
14. Never commit passwords, service-role keys, or secrets.
15. Implement secure server-side operations for sensitive writes.
16. Use sample records only until real-data access has been reviewed.

## Development Rules
- Build incrementally.
- Keep code modular and documented.
- Ensure mobile accessibility.
- Never bypass authentication or RLS.
- Do not alter unrelated repositories or local projects.
- Do not deploy real personal information in public assets.
