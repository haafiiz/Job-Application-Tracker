# JobWise — Job Application Tracker

A responsive, installable full-stack web application for managing job applications, tracking recruitment progress, scheduling follow-up reminders, and analyzing job-search activity.

Built using vanilla JavaScript, Node.js, and SQLite, JobWise supports persistent personal workspaces and isolated, temporary public demo workspaces.

## Key Features

## Live Demo

**[Launch JobWise](https://jobwise-demo.onrender.com)**

Explore the application using fictional sample data in an isolated,
temporary workspace. No registration is required.

> Hosted on Render's free tier. The initial request may take longer
> after periods of inactivity.

### Dashboard & Analytics

- Total, weekly, and monthly application statistics
- Active applications, interviews, offers, and rejections
- Application status visualization
- Application breakdown by role, location, and job portal
- Recent applications and upcoming reminders

### Application Management

- Create, view, edit, and delete applications
- Update recruitment status
- Search, filter, and sort applications
- Validate required fields, field lengths, and application dates

### Recruitment Status Tracking

- Applied
- Under Review
- Shortlisted
- Interview
- Offer
- Rejected
- Withdrawn

### Follow-up Reminders

- Upcoming and due reminders
- Browser notifications in personal mode
- REST API endpoints for reminder data

### Progressive Web App (PWA)

- Installable on supported browsers
- Standalone application experience
- Responsive desktop, tablet, and mobile layouts
- Service worker-based static asset caching
- Offline application shell
- API responses excluded from service worker caching

## Application Modes

JobWise supports two operating modes.

| Feature | Personal Mode | Public Demo Mode |
|---|---|---|
| Database | Persistent SQLite | In-memory SQLite |
| Data | Personal applications | Fictional sample applications |
| Persistence | Across server restarts | Temporary |
| Visitor isolation | Not applicable | Independent visitor workspaces |
| Application limit | No demo-specific limit | 100 per workspace |
| Session expiration | Not applicable | 30 minutes of inactivity |
| Workspace reset | Disabled | Enabled |
| Browser notifications | Supported | Disabled |
| Production deployment | Blocked | Supported |

### Personal Mode

Designed for local, individual use. Application records are stored in a persistent SQLite database.

Personal mode does not provide authentication and must not be exposed publicly.

### Public Demo Mode

Designed for safe, interactive portfolio demonstrations.

- Each visitor receives an independent in-memory SQLite database.
- Workspaces are initialized with seven fictional applications.
- Visitors can create, edit, delete, and manage sample applications.
- Changes made by one visitor do not affect other visitors.
- Sessions expire after 30 minutes of inactivity.
- Each workspace supports up to 100 applications.
- The server supports up to 100 concurrent retained demo sessions.
- Visitors can reset their workspace to its original sample data.
- Demo data is discarded when the server restarts.

Visitors should not enter personal or confidential information.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Backend | Node.js |
| API | REST |
| Database | SQLite (`node:sqlite`) |
| PWA | Web App Manifest, Service Worker |
| Version Control | Git, GitHub |
| Testing | Python, cURL, Chrome DevTools, Manual Testing |

The application uses Node.js built-in modules without third-party runtime dependencies.

## System Architecture

```text
┌───────────────────────────────┐
│       Browser / PWA Client    │
│      HTML / CSS / JavaScript  │
└───────────────┬───────────────┘
                │
                │ REST API
                ▼
┌───────────────────────────────┐
│         Node.js Server        │
│                               │
│  Request Validation           │
│  Security Headers             │
│  Session Management           │
│  Business Logic               │
└───────────────┬───────────────┘
                │
        Application Mode
           ┌────┴────┐
           ▼         ▼
     Personal Mode  Demo Mode
           │         │
           ▼         ▼
     Persistent    In-Memory
       SQLite       SQLite
                   Per Visitor
```

## Security & Data Protection

The application implements several security and data integrity controls:

- Parameterized SQL queries
- Input type and field-length validation
- Strict application date validation
- JSON request body validation
- Request body size restrictions
- Origin validation for state-changing API requests
- Content Security Policy (CSP)
- Security-related HTTP response headers
- HTTP-only demo session cookies
- SameSite cookie protection
- Secure cookies in production
- Visitor session isolation and expiration
- Demo session and application limits
- Generic server error responses
- Production startup protection
- Atomic database transactions for workspace resets

Personal database files and environment configuration files are excluded from version control.

## Database Transaction Management

Demo workspace resets are performed within a single database transaction.

```text
BEGIN TRANSACTION
       │
       ▼
Delete existing applications
       │
       ▼
Insert original sample applications
       │
       ▼
   Successful?
    /       \
  Yes        No
   │          │
 COMMIT    ROLLBACK
```

If an error occurs before the transaction is committed, the previous workspace data is restored through rollback.

## REST API Reference

All API responses are returned as JSON.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Server health check |
| GET | `/api/session` | Application mode and session configuration |
| GET | `/api/options` | Supported statuses and portals |
| GET | `/api/dashboard` | Dashboard statistics |
| GET | `/api/applications` | List, search, filter, and sort applications |
| POST | `/api/applications` | Create an application |
| GET | `/api/applications/:id` | Retrieve application details |
| PUT | `/api/applications/:id` | Update an application |
| PATCH | `/api/applications/:id/status` | Update application status |
| DELETE | `/api/applications/:id` | Delete an application |
| GET | `/api/reminders/upcoming` | Retrieve upcoming reminders |
| GET | `/api/reminders/due` | Retrieve due reminders |
| POST | `/api/demo/reset` | Reset the current demo workspace |

The demo reset endpoint is restricted to demo mode.

## Project Structure

```text
Job-Application-Tracker/
├── data/
│   └── .gitkeep
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── manifest.json
│   ├── sw.js
│   ├── favicon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   └── apple-touch-icon.png
├── .env.example
├── .gitignore
├── package.json
├── server.js
└── README.md
```

The persistent SQLite database is generated locally and is not included in the repository.

## Getting Started

### Prerequisites

- Node.js 22.5 or later
- npm
- Git

### Clone the Repository

```bash
git clone https://github.com/haafiiz/Job-Application-Tracker.git

cd Job-Application-Tracker
```

No third-party runtime dependencies are required.

### Run in Personal Mode

```bash
NODE_ENV=development DEMO_MODE=false npm start
```

### Run in Demo Mode

```bash
NODE_ENV=development DEMO_MODE=true npm start
```

Open the application at:

```text
http://localhost:4173
```

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `4173` | HTTP server port |
| `DEMO_MODE` | `false` | Enables temporary demo workspaces |
| `NODE_ENV` | Unset | Set to development locally or production when deploying |
| `PUBLIC_ORIGIN` | Unset | Trusted public application origin |

An `.env.example` file is provided as a configuration reference.

Environment variables can be supplied directly through the shell or deployment platform. The standard start command does not automatically load an `.env` file.

## PWA Installation

1. Open JobWise in a supported browser.
2. Select the browser's application installation option.
3. Install JobWise.
4. Launch it as a standalone application.

The application shell can be cached for offline access. Application data and API operations require an active server connection.

## Testing & Quality Assurance

JobWise has undergone functional, integration, API, security, boundary-value, negative, and regression testing.

### Test Coverage

| Testing Area | Coverage |
|---|---|
| Functional Testing | Application CRUD, status updates, dashboard, reminders |
| API Testing | REST endpoints, response codes, validation, error handling |
| Integration Testing | Frontend, backend, and database interactions |
| Negative Testing | Invalid inputs, malformed requests, unsupported content types |
| Boundary Testing | Request sizes, field lengths, application and session limits |
| Security Testing | Origin validation, visitor isolation, security headers |
| Session Testing | Session creation, expiration, and capacity |
| Database Testing | Transactions, rollback, and data integrity |
| PWA Testing | Installation, standalone operation, offline shell, caching |
| Regression Testing | Personal mode and public demo mode |

### Selected Regression Results

| Test Suite | Passed | Failed |
|---|---:|---:|
| Demo reset regression | 12 | 0 |
| Transaction rollback regression | 15 | 0 |
| Final personal mode regression | 9 | 0 |
| Production browser smoke testing | 10 | 0 |
| Production CRUD and visitor isolation | 24 | 0 |
| **Total** | **70** | **0** |

The rollback tests simulate a failure before committing a reset transaction and verify that existing records remain unchanged and database operations continue to function.

Testing was performed using Python scripts, cURL, browser developer tools, and manual verification. These results represent selected local regression executions rather than an exhaustive security or performance certification.

## Production Deployment

JobWise is deployed as a Node.js web service on Render's free tier.

- Live URL: https://jobwise-demo.onrender.com
- Runtime: Node.js 26.4.0
- Deployment branch: main
- Application mode: Public Demo
- Health check endpoint: `/api/health`
- Automatic deployment on Git commits

### Build Command

```bash
npm install
```

### Start Command

```bash
npm start
```

### Production Environment Variables

```text
NODE_ENV=production
DEMO_MODE=true
```

Configure `PUBLIC_ORIGIN` with the deployed HTTPS URL when required. The application also supports Render's `RENDER_EXTERNAL_URL` environment variable.

Production startup is blocked unless demo mode is enabled and a valid HTTPS public origin is configured.

## Known Limitations

- Personal mode does not include user authentication.
- Demo data is temporary and is not retained across server restarts.
- Demo workspaces expire after inactivity.
- Browser notifications are unavailable in demo mode.
- Offline access is limited to cached static assets.
- Demo sessions are stored within a single server process.
- The application has not undergone exhaustive load testing or an independent security audit.

## Future Enhancements

- User authentication and authorization
- CSV import and export
- Interview scheduling and tracking
- Advanced job-search analytics
- Resume management
- Dedicated automated API and UI test suites
- Continuous integration and automated regression execution

## Why I Built This

I built JobWise to solve a practical problem: organizing job applications across multiple companies, roles, locations, and recruitment platforms.

The project also demonstrates my hands-on experience with:

- Full-stack application development
- REST API design and testing
- Database design and transaction management
- Software quality engineering
- Security-focused development
- Functional and regression testing
- Defect investigation and resolution
- Progressive Web App development

## Project Status

**Live — Version 1.0.0**

Core implementation, local regression testing, production deployment,
and production smoke testing completed.

The public demo is available for interactive exploration.

## Author

**Hafis Sabeer**

GitHub: https://github.com/haafiiz