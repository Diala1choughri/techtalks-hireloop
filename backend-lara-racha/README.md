# HireLoop Backend: Authentication and Roles

FastAPI + PostgreSQL. This part covers JWT access and refresh tokens, `/me`,
and role-based permissions (`hr`, `manager`, `interviewer`).
Note: `HIRING_MANAGER` in the task = `manager` in the database.

## Setup

1. Start the database: `docker compose up -d`
2. `pip install -r requirements.txt`
3. Copy `.env.example` to `.env` and fill in your own values. Never commit `.env`.
   `POSTGRES_PASSWORD` here must be the same as in the root `.env`, otherwise every request
   fails with `password authentication failed for user "hireloop_user"`.
4. Create test users: `python seed_dev.py`
5. Run from this folder: `python -m uvicorn backend.app.main:app --reload --port 5000`
6. Docs: http://localhost:5000/docs

## JWT secret

Each developer generates their own, at least 32 bytes:

    python -c "import secrets; print(secrets.token_hex(32))"

Put it in `.env` as `JWT_SECRET=...`. Changing it invalidates all existing tokens.

## How it works

1. `POST /api/auth/login` returns `access_token` (15 min), `refresh_token` (7 days) and `user`.
2. The client sends `Authorization: Bearer <access_token>` on each request.
3. On a 401 caused by expiry, the client calls `POST /api/auth/refresh` and gets new tokens.
4. When the refresh token expires, the user logs in again.

Tokens hold `sub` (user id), `type` (access or refresh), `iat`, `exp`, `jti`.
The role is not in the token: it is read from the database on every request, so
role changes and deleted users apply immediately. A token of the wrong type is rejected.

## Endpoints

| Method | Path | Access | Description |
|---|---|---|---|
| POST | /api/auth/login | Public | Tokens and user |
| GET | /api/auth/me | Logged-in user | Profile and role |
| POST | /api/auth/refresh | Valid refresh token | New tokens |
| POST | /api/auth/logout | Public | Client discards tokens (no server-side revocation) |
| GET | /api/auth/hr-only | HR | Sample endpoint protected by role. Replace with real endpoints later |
| GET | /api/jobs/public | Public | Open jobs of every company (job board) |
| GET | /api/jobs | Logged-in user | All jobs of the user's company |
| POST / PUT / DELETE | /api/jobs, /api/jobs/{id} | HR, manager | Create, edit, delete a job |
| POST | /api/applications | Public | Apply: multipart form `job_id, name, email, phone, consent_given, cv_file` (PDF/DOCX, max 5 MB) |
| POST | /api/candidates/lookup | Public | `{exists, applications}`: the candidate's applications and Kanban stage at that job's company |
| GET | /api/applications?job_id= | Logged-in user | Company pipeline: candidate, Kanban `stage`, real `stage_name`, history, `cv_url` |
| PATCH | /api/applications/{id}/status | HR, manager | `{"status": "Applied" / "Screening" / "Interview" / "Offer" / "Rejected"}` |
| GET | /api/applications/{id}/cv | Logged-in user (same company) | Downloads the CV from private storage |

401 = missing, invalid or expired token. 403 = logged in but role not allowed.

The Kanban has 5 fixed columns, but each job has its own stages (seed.sql uses
"Phone screen", "Technical interview"...). Stages are mapped to columns by name
(`screen` → Screening, `interview` → Interview, `offer` → Offer); moving a card to a
column puts it in that job's first stage of the column. "Rejected" closes the
application (`final_decision = rejected`); moving it back to a column re-opens it.

CVs are stored in `backend-lara-racha/private_uploads/` (git-ignored, never served statically).

## Protecting an endpoint by role

Example only. Apply it to real endpoints as they are built:

    @router.post("/example")
    def example(user = Depends(require_roles(ROLE_HR, ROLE_MANAGER))):
        ...

## Test users and password hashing

Passwords are stored as Argon2 hashes, never plain text. Inserting a plain
password in SQL makes login fail (`UnknownHashError`). `seed_dev.py` hashes them for you:

    python seed_dev.py

| Email | Role | Password |
|---|---|---|
| hr@test.com | hr | Test1234! |
| manager@test.com | manager | Test1234! |
| interviewer@test.com | interviewer | Test1234! |

DEV ONLY (fake data). It is safe to run repeatedly: existing users get their
password and role reset. Add a user by adding a line to `USERS` and running it again.

It also prepares the `seed.sql` demo data: the demo staff (for example
`nadine.khoury@cedartech.example`, HR at Cedar Tech) get the password `Test1234!`,
and a placeholder PDF is created for every seeded application's CV.

## Demo day: fresh database

From the repo root (this deletes all data in the local database):

    docker exec hireloop_db psql -U hireloop_user -d hireloop -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
    Get-Content .\schema.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
    Get-Content .\seed.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
    cd backend-lara-racha; python seed_dev.py

Then start the backend from `backend-lara-racha` (`python -m uvicorn backend.app.main:app --port 5000`)
and the frontend from the repo root (`npm run dev`), and log in as `nadine.khoury@cedartech.example`.

## Security (RBAC, validation, CORS, rate limits)

- **Roles:** recruiter-only routes (`POST/PUT/DELETE /api/jobs`, application status update) use
  `Depends(require_recruiter)` (hr and manager). Interviewers get 403, missing token gets 401.
- **Company isolation:** `company_id` always comes from the logged-in user, never from the request.
  Accessing another company's record returns 404.
- **Validation:** Pydantic schemas in `schemas/`. Unknown fields are rejected. Errors return 422
  as `{"message": "Invalid input", "errors": [{"field", "message"}]}`.
- **Errors:** every error is `{"message": "..."}`. A server crash returns a generic 500 and is
  logged on the server only.
- **CORS:** allowed origins come from `CORS_ORIGINS` in `.env` (comma-separated, no `*`).
- **Rate limits** (per IP, in memory): login 5/min, refresh 20/min, public endpoints 10/min.
  Configurable in `.env`. Exceeding them returns 429.
- Security headers are added to every response.

## Testing

**Swagger:** log in with `POST /api/auth/login`, copy `access_token`, click
Authorize, paste the token (without `Bearer`), then call `/api/auth/me`.
Check: no token (401), modified token (401), refresh token used as access (401),
interviewer on `/api/auth/hr-only` (403), HR on it (200).

**Expiry:** temporarily set `ACCESS_MINUTES = 1` in `tokens.py`, log in, wait over
a minute, then reload the frontend. Expect `me` 401, `refresh` 200, `me` 200. Set it back to 15.

**Frontend:** set `DEMO_BYPASS = false` locally in `recruiterlogin.jsx` (do not commit it).
Check Network and Application → Local Storage (`hireloop_access_token`,
`hireloop_refresh_token`). React StrictMode runs the startup check twice in
development, so the refresh sequence can appear twice.

**Automated:**

    python -m pytest tests -v

Requires the database and seeded users.

### Integration tests (SCRUM-38)

`tests/integration.py` tests the API and the database together. Its name does not start
with `test_`, so `pytest tests` skips it. Run it by name:

    python -m pytest tests/integration.py -v

| Test | What it checks |
|---|---|
| `test_end_to_end_recruitment_pipeline_flow` | HR creates a job (4 default stages), candidate lookup (false, then true), candidate applies, moves Applied → Screening → Interview with history rows, deleting a job with active applications is blocked (409), closing it works (200) |
| `test_unauthorized_and_non_recruiter_access_rejected` | No token gets 401; interviewer gets 403 on create, update and delete job |
| `test_cross_company_recruiter_cannot_modify_other_company_job` | HR from another company gets 404 on update and delete |
| `test_invalid_job_payload_and_candidate_lookup_validation` | Short title and unknown status get 422; lookup on a missing job gets 404 |
| `test_invalid_stage_transition_and_duplicate_application_rejected` | Duplicate application and a non-existent stage are rejected by database constraints |

Each test deletes the jobs, candidates and companies it created.

Test emails use `example.com`. Do not use `.test` domains: the email validator rejects
them as reserved and the API returns 422.

## Known limitations

- Logout does not revoke tokens on the server.
- No in-app user management or password reset yet.
- Login looks up users by email only, although the unique rule is (company_id, email).
- "Interviewers see only assigned candidates" and per-company filtering are planned for Sprint 02.