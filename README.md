# Xavinex Project Planner

The Next.js planner stores projects, team schedules, maintenance, and payroll in MongoDB Atlas. Sign up to create an empty workspace. Each account has its own records, settings, and payroll ledger.

## Local development

Use Node.js 22 and npm.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local`. Set `MONGODB_URI` to an Atlas driver connection string. The app selects the `xavinex_project_planner` database.
3. Allow the app server's network in Atlas Network Access and give its database user permission to read, write, and create indexes in that database. The deployment must support multi-document transactions.
4. Run `npm run dev` and open `http://localhost:3000`. Use **Sign up** to create your account, then sign in.

Keep `.env.local` out of version control. Use your hosting platform's secret manager for production values.

| Environment variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Required Atlas URI, used by the server only. Encode special characters in database credentials. |
| `APP_ORIGIN` | Public HTTPS origin for production, for example `https://planner.example.com`. Set this behind a reverse proxy. Locally it can be omitted or set to the exact origin you open in the browser. |
| `AUTH_CLIENT_IP_HEADER` | Optional per-network rate limiting. Set it only when your trusted proxy overwrites this header with the client address. When omitted, auth uses per-account and shared rate limits. |
| `MAINTENANCE_JOB_SECRET` | Random bearer token for the maintenance scheduler. Generate it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. |

## Authentication

Usernames are case-insensitive and unique. The server hashes passwords with salted scrypt and stores only the digest of each session token. Sessions use HTTP-only, SameSite cookies with the Secure flag on HTTPS. A standard session expires after one day and uses a browser-session cookie. Remember me issues a persistent cookie and a 30-day session. Signing out revokes the active session in Atlas. State-changing browser requests require the same origin. [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

Daily work and payroll dates follow the workspace timezone. The backend validates inputs and resolves the owner from the authenticated session. Requests do not accept a workspace owner ID.

## Collections

Planner collections use the `planner_` prefix in `xavinex_project_planner`.

| Collections | Records |
| --- | --- |
| `planner_users`, `planner_sessions`, `planner_authRateLimits` | Accounts, revocable sessions and expiring rate-limit counters. |
| `planner_workspaceSettings` | Operations and payroll settings, dismissed notifications and the workspace revision. |
| `planner_projects`, `planner_employees`, `planner_assignments` | Projects with stage history and deadlines, team roles and availability rules, and queued or active work with per-person ordering. |
| `planner_maintenanceRecords`, `planner_activityHistory` | Maintenance periods, workload and status, with project stage transitions and maintenance changes. |
| `planner_compensation`, `planner_payrollPeriods`, `planner_loans` | Current compensation and advances, plus one historical salary snapshot per employee and payroll month. Period records include calculated rates and totals. |
| `planner_outsourcedPayables`, `planner_agreements`, `planner_payments`, `planner_payrollAudit` | Outsourced obligations and legacy agreements, recorded transfers by date and method, and payroll activity. |

Owner and record IDs are indexed together. A workspace revision guards each transaction across collections. Competing writes receive a conflict and the app reloads the latest records. The scheduler derives availability, forecasts, and notifications from saved work, maintenance and settings. Payroll status and expenditure use the payment ledger, which records payments already made. [MongoDB transactions](https://www.mongodb.com/docs/drivers/node/v6.x/crud/transactions/)

## Backend API

| Endpoint | Behavior |
| --- | --- |
| `POST /api/auth/signup` | Validates the form and creates an account. |
| `POST /api/auth/login` | Verifies credentials and sets a session cookie. |
| `POST /api/auth/logout` | Revokes the active session and clears its cookie. |
| `GET /api/workspace` | Loads operations and payroll, and reconciles due maintenance. |
| `PATCH /api/workspace` | Applies a validated operations change, payroll command, or import using the current `revision` and a UUID `mutationId`. Operations group records by collection using `put` and `remove`. Payroll commands generate periods, edit adjustments, and record payments using server-side amounts and rules. |
| `GET /api/workspace/history?projectId=…` | Loads recent stage and maintenance activity for an owned project. |
| `POST /api/maintenance/expire` | Reconciles expired maintenance across workspaces using the scheduler bearer token. |

## Legacy browser data

Open **Settings → Data Backup** and choose **Import browser backup** from the browser profile that held the previous planner records. The retired workspace is available as a separate import source. JSON backups include operations and payroll, and earlier operations-only JSON files are accepted. Existing records with matching IDs are kept, and known sample data is removed. Import payroll into a workspace with empty payroll history. An import runs as a single transaction against the signed-in workspace.

## Production deployment

Build with `npm run build`. For a standalone deployment, copy `.next/static` to `.next/standalone/.next/static` and `public` to `.next/standalone/public`. Deploy `.next/standalone` and run `node server.js` from that directory. Provide `MONGODB_URI`, `APP_ORIGIN` and `MAINTENANCE_JOB_SECRET` at runtime, serve HTTPS, and allow the production outbound network in Atlas.

Schedule an hourly HTTPS `POST /api/maintenance/expire` with `Authorization: Bearer <MAINTENANCE_JOB_SECRET>`. The job completes expired maintenance even when nobody has the planner open. The workspace read also catches up after downtime. A job returning 503 reports the number of workspaces it could not reconcile and can be retried.

## Verification

Run `npm run lint`, `npm run typecheck`, `npm run test:payroll`, and `npm run build`. With the app running on `http://127.0.0.1:3000`, run `npm run test:integration`. Set `XAVINEX_TEST_URL` for a different local origin. The integration suite exercises MongoDB and uses randomly named accounts and owner-scoped cleanup in the configured database.
