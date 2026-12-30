# Pakistan Rise

Pakistan Rise is a website where people in Pakistan can connect for business and daily needs in one place. It has four main parts: investment listings, a local marketplace, home-cooked food ordering, and a skill/service section.

Live site: https://habibacodex7.pythonanywhere.com
Source code: https://github.com/habiba-codex/pakistan-rise

## What the website includes

- **Investment Centre** - business owners can post their business/idea, and investors can show interest. Each interest request is saved with status and timeline.
- **Marketplace** - local products can be listed and ordered. Orders are saved with order tracking and status updates.
- **Live Kitchen** - home cooks can list food items, and customers can place food orders.
- **Skill Exchange** - people can offer services and receive service requests.
- **Dashboard** - users can see their listings, orders, order tracking, and investment connections in one place.
- **Admin account** - admin can view users, listings, and contact messages.

## Tech used

- Frontend: HTML, CSS, JavaScript
- Backend: Python Flask
- Database: SQLite (`backend/pakistan_rise.db`)

## Run locally

You need Python 3.10 or newer.

```bash
pip install -r requirements.txt
python backend/app.py
```

Then open: http://127.0.0.1:5000

Open it through this address (not by double-clicking HTML files), because the pages use the Flask API.

## Demo data

On first run, the app creates `backend/pakistan_rise.db` and adds sample listings/accounts so the website is not empty.

Sample admin login:
- `admin@pakistanrise.pk` / `RiseAdmin@2026`

Sample user accounts (password: `RiseUser@2026`):
- `ahmed@example.com`
- `fatima@example.com`
- `hassan@example.com`
- `ayesha@example.com`
- `zainab@example.com`

To start with an empty database, delete `backend/pakistan_rise.db` and run with `DISABLE_SEED=1`. You can also set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` to create the first admin.

## Database

The SQLite database stores users, sessions, businesses, investment interests, products, cart items, orders, order tracking events, food listings, food orders, skills, skill requests, reviews, and contact messages.

The `.db` file is ignored by Git, so local data is not uploaded to GitHub.

## Environment variables

See `.env.example`.

- `SECRET_KEY` - app secret (set a fixed value in production)
- `DATABASE_PATH` - SQLite file path
- `PORT` - default 5000
- `FLASK_DEBUG` - `1` for local debugging
- `ALLOWED_ORIGINS` - allowed frontend origins
- `DISABLE_SEED` - `1` to start without sample data
- `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` - first admin for a clean database

No paid API key is required for the main website features. Checkout uses Cash on Delivery / Bank Transfer.

## Order and investment tracking

- When a customer places an order, it is saved in the database and shown in the dashboard with status and timeline.
- When an investor sends interest to a business owner, it is saved and shown in the dashboard. The business owner can review/accept/decline, and the investor can see the updated status.

## Project files

- `backend/app.py` - Flask app, API routes, database setup
- `js/` - frontend JavaScript
- `*.html` - website pages
- `css/styles.css` - styles
- `assets/images/` - images used by the site
- `wsgi.py` - WSGI entry point for hosting
- `render.yaml` - Render config (optional)

## Developer

Habiba Yousaf
