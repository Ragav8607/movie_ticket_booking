# Movie Ticket Frontend

Dependency-free UI for the movie ticket booking backend.

## Run

From the repository root:

```bash
npm run frontend:dev
```

Or from this folder:

```bash
npm run dev
```

The frontend runs on `http://localhost:5173` and calls the API gateway at `http://localhost:3000/api/v1` by default. You can change the gateway URL in the top-right field of the app.

## Backend

Start the backend and infrastructure first:

```bash
npm run docker:up
npm run db:push
npm run db:seed
npm run dev
```

Demo logins:

- `demo@movieticket.test` / `SecurePass123!`
- `admin@movieticket.test` / `SecurePass123!`

## Add a movie

1. Seed or refresh the demo data:

```bash
npm run db:seed
```

2. Sign in from the frontend with `admin@movieticket.test` / `SecurePass123!`.
3. Open `Admin`, unlock with `dbms-project-ticket`, fill the movie form, and submit.
4. Run `npm run db:seed` again whenever you want the demo cities and the next 10 days of showtimes regenerated.
