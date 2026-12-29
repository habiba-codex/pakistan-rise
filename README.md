# Pakistan Rise

Together We Grow. Together We Rise.

Pakistan Rise is a website for Pakistanis to do real business with each other: find investment, buy local products, order home-cooked food, and hire or offer skills. It runs on Python Flask with a SQLite database.

## Run it locally

You need Python 3.10 or newer.

```
pip install -r requirements.txt
python backend/app.py
```

Then open http://127.0.0.1:5000 in your browser. Open it through this address, not by double-clicking the HTML files — the pages call the Flask API.

On the first run, `backend/pakistan_rise.db` is created automatically with a few sample listings and accounts so you can try everything:

- Admin: `admin@pakistanrise.pk` / `RiseAdmin@2026`
- Other accounts: `ahmed@example.com`, `fatima@example.com`, `hassan@example.com`, `ayesha@example.com`, `zainab@example.com` / `RiseUser@2026`

To start with an empty database instead (no sample data), delete `backend/pakistan_rise.db` and run with `DISABLE_SEED=1`. You can create the first admin through `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`:

```
$env:DISABLE_SEED = "1"
$env:INITIAL_ADMIN_EMAIL = "you@example.com"
$env:INITIAL_ADMIN_PASSWORD = "choose-a-strong-password"
python backend/app.py
```

Change or remove the sample accounts before putting the site online.

## What is in the database

`backend/pakistan_rise.db` is a real SQLite file. Everything is stored there:

users, sessions, businesses, investment_interests, interest_events, products, cart_items, orders, order_items, order_events, reviews, cooks, food_items, food_orders, skills, skill_requests, contact_messages.

The database file is in `.gitignore`, so no user data or password hashes go to GitHub. It is created again on first run.

## API keys

No paid API key is needed. Orders are paid on delivery (Cash on Delivery) or through Bank Transfer, so there is no payment gateway key to set up.

Settings are read from environment variables (see `.env.example`):

- `SECRET_KEY` — signing secret; a random one is generated if you do not set it. Set a fixed one for production.
- `DATABASE_PATH` — location of the SQLite file, default `backend/pakistan_rise.db`.
- `PORT` — default `5000`.
- `FLASK_DEBUG` — set `1` for local debugging, `0` otherwise.
- `ALLOWED_ORIGINS` — origins allowed by CORS.
- `DISABLE_SEED` — set `1` for an empty database.
- `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` — create the first admin when `DISABLE_SEED=1`.
- `ALLOW_DEMO_RESET` — disabled by default; set `1` only if you want the admin reset endpoint.
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` — optional, not used by the current checkout.

## Order and investment tracking

After placing an order, a confirmation banner links to `dashboard.html?panel=orders`, where every order stays with its items, total, payment method, status steps, and activity timeline. Sellers update the status from their dashboard.

After expressing investment interest, a banner links to `dashboard.html?panel=requests`, where every connection stays with the business, owner, amount, message, status, and timeline. Business owners can review, accept, or decline; investors can withdraw a pending interest.

## Files

- `backend/app.py` — Flask API, SQLite tables, first-run data, static file serving
- `js/data.js` — API client
- `js/app.js` — navigation, footer, login state, modals
- `js/dashboard.js`, `js/marketplace.js`, `js/investment.js`, `js/kitchen.js`, `js/skills.js` — page logic
- `*.html` — pages
- `css/styles.css` — styles
- `assets/images/` — local images used by listings and pages
- `requirements.txt`, `.env.example`, `.gitignore`, `render.yaml` (Render deploy config)

Passwords are hashed, sessions expire, and cook home addresses are not shown publicly.

## Live deploy (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/habiba-codex/pakistan-rise)

`render.yaml` is set up for a Render Web Service: it installs `requirements.txt`, starts `python backend/app.py`, and checks `/api/health`. Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in Render's environment variables before the first start.

Note: Render's free plan uses an ephemeral filesystem, so the SQLite database resets when the instance restarts or redeploys. For permanent data, attach a Render Disk and set `DATABASE_PATH` to a path inside it (for example `/var/data/pakistan_rise.db`), or move to Postgres.

Quotes from Quaid-e-Azam on the site are taken from recorded speeches and given with their context.
