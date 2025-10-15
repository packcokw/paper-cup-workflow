# Paper Cup Workflow — Web Prototype

A minimal **web-based workflow** for paper cup manufacturing with a **Node.js (Express) backend** and **SQLite database**.

## Features
- Orders: create + list
- Stages per order: Printing → Die-Cut → Stripping → Forming → QC → Archived
- Patch generation per stage (format: `YYYYMMDD-PFX-XXXXXX`)
- Stage updates (`Waiting` → `In Progress` → `Done`)
- Move to next stage (only if current is `Done`)
- Logs for every action

## Quick Start

1. **Install Node.js 18+**.

2. In a terminal:
```bash
cd paper-cup-workflow-prototype
npm install
npm run dev
```
This will start the server at http://localhost:3000 and open the simple dashboard.

> The first run initializes `data.sqlite` and seeds a demo order.

## API (excerpt)

- `GET /api/orders`
- `POST /api/orders` — `{ so_number, client_name, product_name, quantity, order_date }`
- `GET /api/stages/:orderId`
- `PATCH /api/stages/:orderId/:stage` — `{ action: "status" | "patch", status? }`
- `POST /api/moveNext/:orderId`
- `GET /api/logs/:orderId`

## Notes
- Database file: `data.sqlite` in project root.
- See `schema.sql` for table definitions.
- This is a minimal MVP intended for local testing and extension (roles, auth, reports, etc.).

