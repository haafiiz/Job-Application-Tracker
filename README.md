# Job Application Tracker

A responsive full-stack web application for managing job applications, tracking recruitment progress, setting follow-up reminders, and analyzing job-search activity.

The application provides a centralized way to record applications, monitor their current status, search and filter opportunities, and keep track of upcoming reminders.

## Features

### 📊 Dashboard

Get an overview of your job search from a single dashboard.

* Total applications
* Application status breakdown
* Applications by role
* Applications by location
* Applications by job portal
* Recent applications
* Upcoming reminders

### 📝 Job Application Management

Manage the complete lifecycle of a job application.

* Add new applications
* View application details
* Edit application information
* Update application status
* Delete applications
* Validate required fields and application dates

### 🔄 Application Status Tracking

Track the progress of applications through different recruitment stages.

Example statuses:

* Applied
* Screening
* Interview
* Offer
* Rejected
* Withdrawn

### 🔎 Search, Filter & Sort

Quickly find applications using:

* Keyword search
* Status
* Location
* Job role
* Job portal
* Application date
* Sorting and ordering

### ⏰ Follow-up Reminders

Set reminders for important application-related activities.

* Upcoming reminders
* Due reminders
* Browser notifications
* Reminder data exposed through the API for future notification clients

### 📱 Responsive PWA

Designed to work across desktop, tablet, and mobile browsers.

* Responsive application table
* Mobile-friendly application cards
* Mobile navigation
* Installable as a Progressive Web App
* Offline static-shell caching

## Tech Stack

### Frontend

* HTML
* CSS
* JavaScript
* Progressive Web App (PWA)

### Backend

* Node.js
* REST API

### Database

* SQLite

### Architecture

The application follows a simple client-server architecture:

```text
┌─────────────────────────────┐
│        Web / PWA Client     │
│       HTML / CSS / JS       │
└──────────────┬──────────────┘
               │
               │ REST API
               ▼
┌─────────────────────────────┐
│        Node.js Server       │
│          REST API           │
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│        SQLite Database      │
│      jobwise.sqlite         │
└─────────────────────────────┘
```

The frontend communicates with the backend through REST endpoints, while SQLite provides persistent storage for job application and reminder data.

## API

All API responses are returned as JSON.

| Method   | Endpoint                       | Description                                       |
| -------- | ------------------------------ | ------------------------------------------------- |
| `GET`    | `/api/options`                 | Get supported statuses and portals                |
| `GET`    | `/api/dashboard`               | Get dashboard statistics                          |
| `GET`    | `/api/applications`            | Get applications with search, filters and sorting |
| `POST`   | `/api/applications`            | Create a new application                          |
| `GET`    | `/api/applications/:id`        | Get a specific application                        |
| `PUT`    | `/api/applications/:id`        | Update an application                             |
| `PATCH`  | `/api/applications/:id/status` | Update application status                         |
| `DELETE` | `/api/applications/:id`        | Delete an application                             |
| `GET`    | `/api/reminders/upcoming`      | Get upcoming reminders                            |
| `GET`    | `/api/reminders/due`           | Get reminders due today                           |

## Project Structure

```text
Job-Application-Tracker/
│
├── data/
│   └── jobwise.sqlite
│
├── public/
│   ├── index.html
│   ├── styles/
│   ├── scripts/
│   ├── manifest.json
│   └── ...
│
├── server.js
├── package.json
└── README.md
```

## Getting Started

### Prerequisites

Make sure you have:

* Node.js
* npm

### Installation

Clone the repository:

```bash
git clone https://github.com/haafiiz/Job-Application-Tracker.git
```

Navigate to the project:

```bash
cd Job-Application-Tracker
```

Install dependencies:

```bash
npm install
```

Start the application:

```bash
npm start
```

Open the application in your browser:

```text
http://localhost:4173
```

On the first run, the application initializes the SQLite database and creates sample application data.

## Current Scope

This project is currently focused on the core job-application tracking experience:

* Application management
* Recruitment status tracking
* Dashboard insights
* Search and filtering
* Follow-up reminders
* Responsive PWA experience
* REST API
* SQLite persistence

Future versions can extend the platform with features such as authentication, interview tracking, advanced analytics, resume management, import/export, and additional client applications.

## Why I Built This

I built this project as a practical full-stack application to solve a real problem: keeping track of multiple job applications across different companies, roles, locations, and job portals.

The project also provides hands-on experience with:

* REST API development
* CRUD operations
* Database design
* Frontend and backend integration
* Data filtering and sorting
* Responsive UI development
* PWA concepts
* Notification and reminder workflows

## Project Status

**Active Development**

The current version focuses on the core application-tracking workflow, with additional features planned for future iterations.

## Author

**Hafis Sabeer**

GitHub: https://github.com/haafiiz
