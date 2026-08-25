# Jobwise — Job Application Tracker (Phase 1)

A responsive, installable personal job application tracker. It includes a dependency-free Node.js REST API and a web/PWA client that use the same embedded SQLite database. The responsive client changes from a desktop table to touch-friendly application cards and bottom navigation on small screens.

## Run it

```bash
cd /Users/haafiiz/Documents/Codex/2026-08-25/files-pasted-by-the-user-job/outputs/job-application-tracker
npm start
```

Open [http://localhost:4173](http://localhost:4173). The first run creates `data/jobwise.sqlite` with realistic sample entries, which can be edited or deleted. If an earlier JSON data file is present, it is imported once automatically.

## Included Phase 1 functionality

- Dashboard summary cards, status visualisation, role/location/portal insight lists, recent applications, and upcoming reminders.
- Add, view, edit, delete, and status-update flows, with date and required-field validation.
- Search, status/location/role/portal/date filtering, and sorting.
- Web reminder notifications when the page is open and the user grants permission; the due-reminders endpoint is ready for a native push worker later.
- Responsive desktop, tablet, and mobile-browser interface, with a web manifest and offline static shell cache.

## API

All responses are JSON. The app is intentionally userless in Phase 1; future authentication can scope these resources by user without changing the entity shape.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/options` | Supported statuses and portals |
| `GET` | `/api/dashboard` | Dashboard statistics and overview data |
| `GET` | `/api/applications` | Applications, with `q`, filters, `sort`, and `order` query parameters |
| `POST` | `/api/applications` | Create an application |
| `GET` | `/api/applications/:id` | Get one application |
| `PUT` | `/api/applications/:id` | Update an application |
| `PATCH` | `/api/applications/:id/status` | Update only the status |
| `DELETE` | `/api/applications/:id` | Delete an application |
| `GET` | `/api/reminders/upcoming` | Upcoming reminders |
| `GET` | `/api/reminders/due` | Reminders due today, usable by web/native notification clients |

## Architecture

`public/` is the web/PWA client, `server.js` is the shared API boundary, and `data/jobwise.sqlite` holds the Phase 1 persistence model. A mobile client can call the same endpoints and use the same reminder data; the API does not depend on the web UI.
