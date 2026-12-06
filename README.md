# HireLoop

HireLoop is a multi-company hiring platform. This repository contains the PostgreSQL database schema, migrations, demo data, and sample queries.

## Requirements

- Docker Desktop
- Git
- PowerShell (recommended for Windows)

## Project Structure

- `schema.sql` - Creates the database tables, relationships, constraints, and indexes.
- `migrations/` - Contains database migration scripts.
- `seed.sql` - Inserts sample data for three demo companies.
- `demo_queries.sql` - Contains seven sample queries demonstrating database functionality.
- `docker-compose.yml` - Configures the PostgreSQL 17 container.
- `.env.example` - Template for the local database password.

## Database Setup

### 1. Configure the environment

Copy the example environment file:

```powershell
Copy-Item .env.example .env
```

Open `.env` and replace `your_local_password` with your own local PostgreSQL password.

Do not commit or share your `.env` file.

If you already have a `.env` file, keep it and check that `POSTGRES_PASSWORD` is configured correctly.

### 2. Start PostgreSQL

Run:

```powershell
docker compose up -d
```

This starts the PostgreSQL container named `hireloop_db`.

### 3. Create the database schema

For a fresh, empty database, run:

```powershell
Get-Content .\schema.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
```

Do not run this against an existing populated database.

### 4. Apply migrations (existing databases only)

If your database was created using an older version of the schema, run:

```powershell
Get-Content .\migrations\001_global_user_email_and_status_indexes.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
```

This migration ensures globally unique staff email addresses and adds indexes for filtering jobs and applications by company and status.

A fresh database created using the current `schema.sql` already includes these changes, so this migration is not necessary for a fresh setup.

### 5. Insert demo data

Run:

```powershell
Get-Content .\seed.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
```

The seed script inserts sample companies, staff, jobs, candidates, applications, interviews, scorecards, and communications.

### 6. Run demo queries

Run:

```powershell
Get-Content .\demo_queries.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
```

The seven queries demonstrate:

1. Kanban board and application stages.
2. Candidate application stage history.
3. Submitted scorecards.
4. Submitted and draft scorecards.
5. Job and application statistics.
6. Candidate communication history.
7. Company data isolation.

## Important Notes

- Run `schema.sql` only on a fresh, empty database.
- Apply migrations when upgrading an existing database that needs those changes.
- The demo seed script is designed to be repeatable.
- Demo password hashes are placeholders and must be replaced with valid hashes before authentication can be tested.
- Never commit `.env` files, passwords, or other secrets.
# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
