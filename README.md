# Info Creator

Info Creator is a React writing workspace for drafting, editing, and exporting AI-assisted content. It includes prompt settings, a rich-text editor, and readability analysis.

[Open the live app](https://content-creation-lac.vercel.app/)

## 20-second walkthrough

[![Watch the 20-second Info Creator walkthrough](https://portfolio-peach-six-0834l81qqj.vercel.app/assets/info-creator-demo-preview.webp)](https://portfolio-peach-six-0834l81qqj.vercel.app/#info-creator-demo)

[Watch the walkthrough](https://portfolio-peach-six-0834l81qqj.vercel.app/#info-creator-demo) for a live draft, A/B testing, the document editor, and the dashboard.

## Quick start

Use Node.js 22 or later and run:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. To run the Flask account, generation and sync routes locally, install `requirements.txt` in a Python virtual environment and run `flask --app app run --port 5000` from the repo root. The Vite dev server forwards `/api` to that port. Generation requires a configured model provider; do not put private keys in Vite client variables or deploy them in the browser bundle.

## Accounts and cloud history

Use the original sign-in or registration screen to access real generation and sync.
New registrations use hashed passwords and
expiring, server-verified HttpOnly sessions. Email addresses are identifiers;
email ownership verification and password-reset email delivery are not yet implemented.

Cloud data is scoped by a random account ID, not a submitted email or user ID.
Production requires a reachable MongoDB connection; local development uses a
separate private SQLite database. Existing email-keyed database records are left
untouched. Old browser-only logins are not accepted as server credentials;
on a device with previous drafts, download a backup or explicitly import old
local data after registering. No old plaintext passwords are uploaded.
Sync uses per-key revision checks; conflicts preserve local and server copies rather than silently overwriting one. The original dashboard calculates local heuristic metrics; the original editor saves through its Save button.

Run both test suites with:
```sh
python -m unittest discover -s tests -p 'test_*.py' -v
node --test tests/*.mjs
npm run build
```

## Server-side AI generation

The browser now calls `POST /api/generate`. Provider requests and credentials stay
in Flask. Use **server-only** environment variable names:

- `OPENAI_API_KEY` (optional `OPENAI_MODEL`, defaults to GPT-5 mini)
- `GEMINI_API_KEY` (optional `GEMINI_MODEL`, defaults to Gemini 3.5 Flash-Lite)
- `HF_TOKEN` (optional `HF_MODEL`, defaults to the current Mistral Nano preview
  through the Hugging Face router; availability depends on your token and plan)
- `MONGODB_URI` in deployed environments, for private accounts, cloud history and shared generation usage counters. Optionally `MONGODB_DB_NAME` (default `info_creator` when the URI does not specify a database).

The backend temporarily accepts the old VITE-prefixed key names for existing
deployments, but the frontend never reads them. Rotate previously exposed
credentials immediately in each provider's dashboard, configure the new
server-only names, and remove the old variables. Do not use browser-prefixed
secrets or print credentials. Check older deployment URLs and provider usage as
well; a fresh deployment cannot invalidate previously downloaded credentials.

Production generation is limited to 5 requests/minute and 30/day per client IP,
and 120 requests/day total (with up to three bounded provider attempts per
request). It fails closed if shared quota tracking cannot connect to MongoDB.
Local development uses the SQLite account store and an in-memory generation limiter. Demo mode does not make paid provider calls.
Configure provider budgets and tighter controls before opening a high-traffic
public app. Actual provider/model and any fallback are returned independently
from the generated draft. Provider errors are not exposed.

Run the mocked routing/security tests without provider calls:

```sh
python -m unittest discover -s tests -v
npm ci
npm run build
```

## Screenshots and architecture

### Application Architecture

<p align="center">
<img src="./assets/1.png" width="900">
</p>

---

### Landing Page

<p align="center">
<img src="./assets/2.png" width="900">
</p>

---

### AI Content Generation

<p align="center">
<img src="./assets/3.png" width="900">
</p>

---

### Generated Content

<p align="center">
<img src="./assets/4.png" width="900">
</p>

---

### Rich Text Editor

<p align="center">
<img src="./assets/5.png" width="900">
</p>

---

### Text Formatting

<table align="center">
<tr>
<td align="center">
<img src="./assets/6.png" width="450"><br>
Bold Formatting
</td>

<td align="center">
<img src="./assets/7.png" width="450"><br>
Font Selection
</td>
</tr>
</table>

---

### Content Workspace

<p align="center">
<img src="./assets/8.png" width="900">
</p>

---

### Content History

<p align="center">
<img src="./assets/9.png" width="900">
</p>

---

### Generated Content Preview

<p align="center">
<img src="./assets/10.png" width="900">
</p>

---

### Session Management

<p align="center">
<img src="./assets/11.png" width="900">
</p>

---

### Social Media Post Example

<p align="center">
<img src="./assets/12.png" width="700">
</p>

---

### Dashboard

<p align="center">
<img src="./assets/13.png" width="900">
</p>

---

### Rename Session

<p align="center">
<img src="./assets/14.png" width="900">
</p>

---

### Updated Session

<p align="center">
<img src="./assets/15.png" width="900">
</p>

---

### Loading Screen

<p align="center">
<img src="./assets/16.png" width="900">
</p>

---

### Light Theme

<p align="center">
<img src="./assets/17.png" width="900">
</p>

---

### Theme Comparison

<table align="center">
<tr>

<td align="center">
<img src="./assets/29.png" width="450"><br>
Dark Theme
</td>

<td align="center">
<img src="./assets/30.png" width="450"><br>
Light Theme
</td>

</tr>
</table>

---

### LinkedIn Post Generator

<p align="center">
<img src="./assets/37.png" width="900">
</p>

---

### Email Draft Generator

<p align="center">
<img src="./assets/38.png" width="900">
</p>

---

### Blog Introduction Generator

<p align="center">
<img src="./assets/49.png" width="900">
</p>

---

### General Content Generator

<p align="center">
<img src="./assets/51.png" width="900">
</p>
