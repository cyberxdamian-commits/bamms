# BAMMS  —  Barangay Management & Monitoring System
 
BAMMS is a web application for barangay offices to track **staff attendance**, manage **leave requests**, and run **barangay meetings** (scheduling, attendee tracking, and minutes) — with separate portals for staff and administrators.
 
It is built with Next.js and Supabase, deployed on Vercel, and works offline as an installable app.
 
## Features
 
### For staff
- **Clock in / out** from the dashboard, including **Work From Home** check-in and check-out
- **Attendance calendar and history** with check-in time, check-out time, duration, and on-site/WFH type
- **Leave requests** (leave, absent, day off) with status tracking; approved and rejected leave shows on the calendar
- **Leave form template** that can be downloaded as a Word document
### For administrators
- **Live attendance report** (updates in real time) with **Excel export**
- **Staff management**: add, view, edit, and review each staff member's attendance, and **assign a barangay position** (Barangay Secretary, Barangay Treasurer, SK Chairperson, Barangay Kagawad, Barangay Tanod, or Barangay Health Worker). New staff start **unassigned**.
- **Certification requests**: full access, including deleting requests
- **Approvals**: review what the Barangay Secretary creates. **Approve or reject meetings and certification requests**; a badge in the menu shows how many are waiting. Rejections carry a reason the Secretary sees.
- **Activity Log**: an audit trail (who, what, when) of position assignments, approvals, meeting records, and certification requests, with filters for the Barangay Secretary
- **Leave request management**: approve or reject with notes, and export to Excel
- **Barangay meetings**: schedule meetings and update their status (scheduled / completed / cancelled). For each meeting, admins can:
  - pick the **attendees** from the staff who clocked in that day (present or work-from-home are marked for you)
  - record **action items and resolutions** with the person responsible and a deadline
  - write the **meeting notes** and enter the **Barangay Secretary** and **Punong Barangay** names for the approval lines
  - **export the minutes to Word** as a formatted document with attendance, notes, action items, and signature lines
### For the Barangay Secretary
- New staff accounts start **unassigned**. The Super Admin (Punong Barangay) assigns their barangay position in **Manage Staff**; people cannot choose their own.
- The menu **adapts to the position**: a Barangay Secretary sees **Barangay Meetings** and **Certification Requests** (and a link back to their own dashboard), but not the admin-only pages.
- **Meetings** the Secretary creates stay *pending approval* until the Super Admin approves them. Editing an approved meeting sends it back for review.
- **Certification requests** follow the same rule: the Secretary files them, the Super Admin approves or rejects, and the Secretary then **releases** an approved one (or fixes and resubmits a rejected one).
- **Certification requests**: record a resident's request (clearance, residency, indigency, good moral character, business clearance, other), then move it through *pending → processing → approved → released* (or *rejected*).
- Everything the Secretary does is recorded in the **Activity Log**.

### Platform
- **Secure registration** with a 6-digit email verification code and password confirmation. Public sign-up can only ever create a standard staff account; there is no admin code
- **Role- and position-based access** (admin, staff, and staff with a barangay position), backed by Supabase Row Level Security
- **ID-number kiosk** for clocking in and out (built into the app at `/kiosk`, and also available as a standalone app in [`kiosk/`](kiosk/README.md))
- **Offline support**: installable PWA with a service worker, a local queue for actions taken offline, and automatic sync when the connection returns
- **Philippine time by default**: all attendance dates and times use `Asia/Manila`, regardless of where the server runs
- **Diagnostics page** (`/diagnostics`) for checking environment variables and the database connection
## Tech stack
 
| Area | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions) with React 19 and the React Compiler |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4, lucide-react icons |
| Backend | Supabase (PostgreSQL, Auth, Realtime, Row Level Security) |
| Email | Nodemailer (SMTP, e.g. Gmail) or Resend |
| Documents | `xlsx` (Excel exports), `docx` (Word documents) |
| Hosting | Vercel |
 
## Getting started
 
### Prerequisites
- Node.js **20.9 or newer** and npm
- A [Supabase](https://supabase.com) project
- An email sender: a Gmail account with an [app password](https://myaccount.google.com/apppasswords) (requires 2-Step Verification), **or** a [Resend](https://resend.com) account
### Install and run
 
```bash
git clone https://github.com/cyberxdamian-commits/bamms.git
cd bamms
npm install
```
 
Create a `.env.local` file in the project root (see [Environment variables](#environment-variables)), then:
 
```bash
npm run dev
```
 
Open [http://localhost:3000](http://localhost:3000).
 
Other commands:
 
```bash
npm run build   # production build
npm start       # run the production build
npm run lint    # ESLint
npx tsc --noEmit  # type-check (recommended before every push)
```
 
### Environment variables
 
Create `.env.local` locally, and add the same variables under **Settings → Environment Variables** in Vercel for production.
 
| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anon (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service-role key. **Server only; never expose it.** |
| `NEXT_PUBLIC_APP_URL` | Recommended | Public URL of the app, e.g. `https://your-app.vercel.app` (no trailing slash). Used in links sent by email. |
| `SMTP_HOST` | Email option A | e.g. `smtp.gmail.com` |
| `SMTP_PORT` | Email option A | e.g. `465` |
| `SMTP_USER` | Email option A | The sending account, e.g. your Gmail address |
| `SMTP_PASS` | Email option A | App password for that account |
| `SMTP_FROM` | Optional | Sender shown to recipients, e.g. `BAMMS <you@gmail.com>` |
| `RESEND_API_KEY` | Email option B | Resend API key |
| `RESEND_FROM_EMAIL` | Optional | Sender address for Resend. Without a verified domain, Resend only delivers to your own account email. |
| `NEXT_PUBLIC_APP_TIME_ZONE` | Optional | Time zone for attendance. Default: `Asia/Manila` |
| `VERIFICATION_CODE_SECRET` | Optional | Extra secret for hashing verification codes. Defaults to the service-role key. |
| `NEXT_PUBLIC_KIOSK_URL` | Optional | URL of the standalone kiosk app. Default: `http://localhost:3001` |
 
> **Email provider order:** if the `SMTP_*` variables are set, SMTP is used; otherwise Resend is used. If neither is configured, no verification email can be sent.
>
> **Never commit `.env.local`** or paste keys into the repository. Treat the service-role key and SMTP password as secrets.
 
## Database setup
 
BAMMS uses these tables: `profiles`, `attendance`, `leave_requests`, `meetings`, `meeting_attendees`, `meeting_minutes`, `meeting_action_items`, `certification_requests`, and `activity_log`.
 
- Meeting tables: see [DATABASE_SETUP.md](DATABASE_SETUP.md)
- Action items and approval names for meetings: run [docs/sql/supabase_meeting_inputs.sql](docs/sql/supabase_meeting_inputs.sql)
- Barangay positions, certification requests, the audit log, and the Secretary's access to the meeting tables: run [docs/sql/supabase_positions_certifications.sql](docs/sql/supabase_positions_certifications.sql) (after the script above)
- Admin-assigned positions, the approval rules for meetings and certification requests, and the protected profile columns: run [docs/sql/supabase_assignment_and_approvals.sql](docs/sql/supabase_assignment_and_approvals.sql) (after the script above)
- Table definitions for `profiles`, `attendance`, and `leave_requests`: see [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
- Older one-off setup and migration guides: [`docs/archive/`](docs/archive/)
Run SQL in **Supabase → SQL Editor**. Columns added after the initial schema:
 
```sql
-- 6-digit email verification code (stored as a hash, never in plain text)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_verification_code_hash       text,
  ADD COLUMN IF NOT EXISTS email_verification_code_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_verification_attempts        integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_verification_last_sent_at    timestamptz;
 
-- Recording when a meeting was completed
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS completed_at timestamptz DEFAULT NULL;
```
 
### Row Level Security
 
Row Level Security (RLS) should be **enabled** on every table. The intended access model is:
 
| Table | Staff | Admin |
|---|---|---|
| `attendance` | Read, create, and update their own rows | Read and edit all rows |
| `leave_requests` | Read their own; create their own as `pending`; delete their own pending requests | Read, approve, reject, and delete all |
| `meetings` | No access (Barangay Secretary: create and edit; new meetings start *pending approval*; cannot delete an approved one) | Full access, including approving and rejecting |
| `meeting_minutes`, `meeting_attendees`, `meeting_action_items` | No access (Barangay Secretary: full access) | Full access |
| `certification_requests` | No access (Barangay Secretary: create, edit while open, release once approved; cannot approve) | Full access: approve, reject, release, delete |
| `activity_log` | No access | Read only. Entries are written by the server and cannot be edited or deleted. |
 
Only an administrator can change `role`, `position`, or `email_verified` on a profile; a database trigger enforces this even for direct API calls, and a profile created through the API always starts as an unverified `staff` account. Server actions and the kiosk use the **service-role key**, which bypasses RLS, so they are unaffected by these policies. Because of that, keep the service-role key strictly server-side. Run Supabase's **Advisors → Security Advisor** after any schema change to catch tables without RLS or policies that are too permissive.
 
## Roles, positions, and approvals

| Who | How they get it | What they can open |
|---|---|---|
| **Super Admin** (the Punong Barangay) | Another Super Admin changes the role in **Manage Staff → Edit** (the first one is created in the database, see below) | Everything, and the only one who assigns positions and approves records |
| **Staff** | Anyone who registers. They start **unassigned**, waiting for the Super Admin to choose their position | Their own dashboard, attendance, and leave requests |
| **Barangay Secretary** (a position) | The Super Admin assigns it in **Manage Staff** | Staff access, plus Barangay Meetings and Certification Requests |
| Other positions (Treasurer, SK Chairperson, Kagawad, Tanod, Health Worker) | The Super Admin assigns them | Staff access; no extra tools yet |

How it works:

1. **Positions are assigned by the Super Admin only.** The database refuses any change to `position` or `role` that does not come from an administrator, even if someone calls the API directly.
2. The **Barangay Secretary creates** meetings and certification requests. They start as *pending approval*.
3. The **Super Admin approves or rejects** them, with a reason when rejecting. This is enforced by database triggers: the Secretary cannot approve their own work or edit an approved certification request, and the reviewer name is stamped by the database.
4. For certification requests the Secretary then **releases** an approved one. Released requests are final.
5. Every assignment, approval, and rejection appears in the **Activity Log**.

### Creating administrators

There is no public admin sign-up. To create the first administrator, register normally, then run this once in the Supabase **SQL Editor** (the SQL Editor is not restricted by the profile trigger):

```sql
UPDATE public.profiles SET role = 'admin' WHERE email = 'the.punong.barangay@example.com';
```

After that, administrators can promote other accounts in **Manage Staff → Edit** (role field). Administrators cannot change their own role, so the last administrator cannot lock everyone out by accident.

## How registration and verification work
 
1. A person registers with name, email, and password (minimum 8 characters, entered twice). Registration always creates a standard staff account.
2. The server creates the account and emails a **6-digit code** that expires in **10 minutes**.
3. The person enters the code on the verification screen. After **5 wrong attempts** the code is discarded and a new one must be requested. **Resend** is available after a 60-second cooldown.
4. On success the account is confirmed and the person is signed in automatically. They land on their dashboard as **unassigned** staff until the Super Admin assigns a barangay position.
Only a keyed hash of the code is stored, and the code is never sent to the browser. If someone closes the page before verifying, signing in shows an **Enter verification code** link (`/verify-code`).
 
Staff accounts created by an admin under **Manage Staff → Add** use a verification **link** (`/verify-email`) instead of a code.
 
## Project structure
 
```
app/
  page.tsx                 Landing page (Staff / Admin / Register)
  login/, register/        Authentication and the verification-code screen
  verify-code/, verify-email/
  dashboard/               Staff dashboard, leave requests, attendance calendar
    admin/                 Admin dashboard: attendance, staff, meetings, profile
      meetings/            Scheduling, attendees, action items, minutes, Word export
      certifications/      Certification requests (admin and Barangay Secretary)
      activity/            Audit log (admin only)
  kiosk/                   ID-number clock in/out
  diagnostics/             Environment and database checks
  api/                     Diagnostics, offline sync, and email verification routes
lib/
  supabase/                Browser and server Supabase clients
  email/                   Email sending and verification-code helpers
  offline/, realtime/      Offline queue/sync and Supabase realtime hooks
  utils/datetime.ts        Time zone helpers (Asia/Manila)
  positions.ts             Barangay positions and which sections each may open
  auth/access.ts           Current profile and access checks for pages and server actions
  audit.ts                 Writes the activity log
kiosk/                     Standalone kiosk app (runs on port 3001)
public/                    PWA manifest, service worker, offline page
docs/                      Audit report, SQL scripts (docs/sql), and archived guides
```
 
## Deploying to Vercel
 
1. Push the repository to GitHub and import it in [Vercel](https://vercel.com/new).
2. Add the environment variables listed above, at minimum the three Supabase variables, `NEXT_PUBLIC_APP_URL`, and an email provider.
3. Deploy. Pushing to `main` triggers a new deployment automatically.
4. After **changing environment variables**, redeploy (without the build cache), because `NEXT_PUBLIC_*` values are built into the app.
5. Optional: add a custom domain under **Settings → Domains**, then update `NEXT_PUBLIC_APP_URL` and redeploy.
The standalone `kiosk/` app is a separate Next.js project. If you use it, deploy it as its own Vercel project with its own environment variables (see [kiosk/README.md](kiosk/README.md)).
 
## Troubleshooting
 
- Open `/diagnostics` to check environment variables and the database connection.
- **No verification email arrives:** check the Vercel function logs for `SMTP send error` or `Resend send error`. Gmail needs an app password (not your normal password) and 2-Step Verification. Resend without a verified domain only delivers to your own account email.
- **A save or status change fails silently:** check Row Level Security policies in Supabase; the app shows the database's error message where it can.
- **Times look 8 hours off:** make sure you are running the latest code (`lib/utils/datetime.ts`) and that `NEXT_PUBLIC_APP_TIME_ZONE` is unset or set to your time zone.
- More help: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
## Documentation
 
- [DATABASE_SETUP.md](DATABASE_SETUP.md) — meeting tables
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) — table definitions and common problems
- [kiosk/README.md](kiosk/README.md) — standalone kiosk app
- [docs/CODEBASE_AUDIT_REPORT.md](docs/CODEBASE_AUDIT_REPORT.md) — codebase audit
- [docs/archive/](docs/archive/) — older setup guides (some describe the earlier link-based verification and may be outdated)