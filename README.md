# BuildStock: Construction stock, site material and site cash

One website for all godowns and sites: what material is where, material coming in with bills, sending material with signatures, daily site expenses and cash in hand. Hindi + English, works on phone like an app (PWA).

**Stack:** React 18 + Three.js (react-three-fiber) · Node.js + Express · PostgreSQL (Supabase) · Supabase Storage for bill photos

---

## Kaun kya kar sakta hai / Who can do what

| Kaam / Action | Main Admin (`super_admin`) | Admin | Site Incharge |
|---|:-:|:-:|:-:|
| Sabhi godown + site dekhna / see everything | ✅ | ✅ | ❌ only own sites |
| Naya site/godown, naya item | ✅ | ✅ | ❌ |
| Stock add karna (opening) | ✅ | ✅ | ❌ |
| Maal bhejna (challan + sign) | ✅ | ✅ from anywhere | ✅ from own site (e.g. return to godown) |
| Maal receive karna (sign) | ✅ | ✅ at godowns | ✅ at own site |
| Maal aaya (bill + photo) | ✅ auto-approved | ✅ auto-approved | ✅ goes for approval |
| Kharcha / paisa mila entry | ✅ | ✅ (for any person) | ✅ own, goes for approval |
| Approve / reject entries | ✅ | ✅ | ❌ |
| Edit pending entries | ✅ | ✅ | ✅ own |
| Edit / delete **approved** entries | ✅ (stock auto-corrected) | ❌ | ❌ |
| Stock correction after physical count | ✅ | ❌ | ❌ |
| Site band karna (close) | ✅ | marks "closing" only | ❌ |
| Users, passwords, activity log | ✅ | ❌ | ❌ |

A site incharge sees **only their own site(s)** and **only the cash in their own hand**: not other sites, other people's money, or their bill photos. This is enforced on the server, not just hidden in the screen.

## Main features

- **Stock everywhere:** item × location matrix, per-site stock, full ledger of every in/out (who, when, why).
- **Challan (transfer):** sender signs with a finger → stock leaves the source ("on the way") → receiver enters what actually arrived, signs → stock lands. Shortages are recorded. Reject or cancel returns the stock. Printable challan.
- **Material received:** date, bill no., company, vehicle, items + rate, bill photos (camera opens directly on phone, photos are compressed before upload).
- **Material used:** cement/steel consumed at site reduces site stock.
- **Cash:** office → incharge money (credit) and daily expenses by category (debit), with bill photo. Balance per site per person. Bulk approve.
- **Site closing:** return list (returnable items like shuttering, tools, fans, mattresses), one-click "return all to godown" challan; site can only be closed when stock is zero and nothing is in transit.
- **Reports:** stock, cash, bills, challans, ledger: on screen, **Excel download**, **Print / Save as PDF** (Hindi prints correctly).
- **3D:** animated construction scene on login; dashboard 3D view where each godown/site is a tower (height = stock, coloured by category). Click a tower to open it. 3D code loads only on those two screens, so the rest of the site stays fast on cheap phones.

## Security

- Passwords hashed with bcrypt (cost 12); minimum 8 chars with letter + number; **forced password change on first login** and after reset.
- **Account lock:** 5 wrong passwords → locked 15 minutes (Main Admin can unlock). Login rate-limited per IP.
- Session in an **httpOnly, Secure, SameSite=strict cookie** (JavaScript cannot read it), 12 h sliding expiry. Password change / role change / disable **logs out all devices** instantly. "Log out all devices" button.
- CSRF protection (SameSite + required custom header), strict Content-Security-Policy, HSTS, clickjacking protection (Helmet).
- Every query is parameterised; every input validated (zod); stock can never go negative (row locks inside transactions).
- Bill photos are in a **private** bucket and only served through the server after a permission check; file type checked by content (not by name); size limited.
- **Activity log** of every login, failed login, create/edit/approve/delete, with before/after values and IP.
- Excel export is protected against formula injection.

---

## Apne PC par chalana (sabse aasan) / Run on your PC, easiest

Database install karne ki zaroorat nahi: project apna private database khud chalata hai.

**Windows:**
1. https://nodejs.org se **Node.js LTS** install karein.
2. GitHub par **Code → Download ZIP** karein, zip ko extract karein (Desktop par).
3. Folder mein **`START-WINDOWS.bat`** par double-click karein. Pehli baar 3-5 minute lagenge (internet chahiye).
4. Browser mein **http://localhost:4000** khulega. Login: `owner` / `Owner@12345` (phir naya password banana hoga).
   Demo logins, password `Demo@1234`: `ramesh` (admin), `vijay` (site incharge).
5. Band karne ke liye kaali window mein `Ctrl + C`, ya window band kar dein. Agli baar phir `START-WINDOWS.bat`.

**Mac / Linux:** `npm install && npm run build && npm run local:demo`

Saara data `.localdb` folder mein rehta hai. Sab kuch shuru se karna ho to server band karke `.localdb` folder delete kar dein.
Code badalne ke baad (update) `client/dist` folder delete karke phir `START-WINDOWS.bat` chalayein, website dobara build hogi.

## Run on your computer (with your own PostgreSQL)

Needs Node.js 20+ and PostgreSQL.

```bash
cp .env.example .env      # set DATABASE_URL to your local Postgres and a JWT_SECRET; leave SUPABASE_* empty
npm install
npm run build             # builds the React app
npm run seed:demo         # optional: demo godowns, sites, items, entries
npm start                 # http://localhost:4000
```

First start prints the Main Admin username/password (or uses `SUPERADMIN_PASSWORD`). Demo logins (password `Demo@1234`): admins `ramesh`, `sunita`; site incharges `vijay`, `anil`, `suresh`, `mahesh`.

For live-reload UI development: `npm run dev` in one terminal and `cd client && npm run dev` in another (http://localhost:5173).

Tests (needs a running server on an empty database): `npm test`

## Put it online (Supabase + Render)

**1. Supabase (database + photo storage, free tier to start)**
1. Create a project at supabase.com (region: Mumbai `ap-south-1`).
2. *Project Settings → Database → Connection string → Session pooler* → copy the URI and put your DB password in it → this is `DATABASE_URL`.
3. *Project Settings → API* → copy *Project URL* (`SUPABASE_URL`) and the **service_role** key (`SUPABASE_SERVICE_ROLE_KEY`). Keep this key secret.
4. Nothing else: tables and the private `buildstock` photo bucket are created automatically on first start.

**2. Render (runs the website)**
1. Push this folder to a GitHub repo.
2. render.com → *New → Blueprint* → pick the repo (uses `render.yaml`), or *New → Web Service* with build `npm ci && npm run build`, start `npm start`.
3. Fill in `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPERADMIN_PASSWORD` (`JWT_SECRET` is generated for you).
4. Deploy → open the `.onrender.com` link → log in as `owner` → set your new password → *Users* → create your admins and site incharges (each gets a temporary password to share with them).
5. Optional: add your own domain in Render (free HTTPS).

**Costs:** Supabase free = 500 MB database + 1 GB photos (thousands of bills); free projects pause after a week with no use, so the Pro plan ($25/month) is better once in daily use. Render free sleeps after 15 min idle (first open takes ~1 min); Starter plan ($7/month) stays always on.

**Backups:** Supabase Pro has daily backups. On free, use *Reports → Excel* regularly, or `pg_dump "$DATABASE_URL" > backup.sql`.

## Install on phone

Open the site in Chrome (Android) → menu → *Add to Home screen* / *Install app*. On iPhone Safari → Share → *Add to Home Screen*. There is also an *Install app* button on the *My Account* page when the browser allows it.

## Project layout

```
server/
  index.js            Express app, security headers, routes, first-start admin
  db/schema.sql       all tables (created automatically)
  lib/                db, auth/roles, stock ledger, file storage, audit log
  routes/             auth, users, locations, items, stock+usage, receipts, transfers, cash, files, dashboard, reports
  seed-demo.js        demo data
  test/api.test.js    end-to-end API tests (roles, stock, challan, cash, closing)
client/
  src/pages/          one file per screen
  src/three/          LoginScene (animated building + crane), StockScene (3D stock towers)
  src/lib/i18n.jsx    Hindi / English text
  public/             PWA manifest, service worker, icons
```
