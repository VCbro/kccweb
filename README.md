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


## 🚜 Gaadiyon ka alag app (Windows .exe)
Folder `vehicles-app/` me ek alag Windows app hai. Isme dikhta hai ki kitni gaadiyan hain, kaun si kahan hai, aur kab kahan gayi. Saara data Excel me save hota hai.
Taiyar exe yahan hai: **`downloads/KCC-Vehicles-Windows.zip`**. Ise extract karke `KCC-Vehicles.exe` chalayein. Poori guide (screenshots ke saath): **`downloads/KCC-Vehicles-Guide.pdf`**. Developer jaankari [vehicles-app/README.md](vehicles-app/README.md) me hai.

## ⚙️ Settings: section chalu / band
Main Admin **⚙️ Settings** me poora **Stock system** (stock report, items, chalan/transfer, site stock) chalu ya band kar sakta hai.
Ye abhi default **band** hai. Band karne se koi data nahi mitta, sirf sabke liye chhup jata hai.

## Main features

- **One supervisor per site:** each site has exactly one supervisor who does that site's entries, so the account never gets mixed up.
- **Invoices / bills:** invoice no., invoice date, company and amount. Cement/steel bought for use = invoice only (no stock). New material that stays with us (grinder, fan, tools…) is ticked "new material bought" and goes into that site's stock after approval. Search by invoice no. or company.
- **Type any item:** in invoices and challans an item not in the list can be typed by hand (e.g. "Gas bottle"). A typed item in a challan is not deducted from the sender (it was never in its stock) and is added at the receiver.
- **Workers & hazri:** supervisor adds workers, marks daily hazri (present / half day / absent / leave (raja) / off (chhutti)), sees the month register. Admins set a daily rate that supervisors never see.
- **Worker ledger:** hazri per month + every upad (advance) given; admins also see earned and balance to pay.
- **Expense heads:** upad (choose worker + details), side expenses (tea/snacks), diesel/petrol (separate), others, or type any new category. Totals per head shown on the cash page.
- **Full backup:** Main Admin → Reports → *Full backup*: one Excel with summary, all stock, invoices, cash, challans, users, and one sheet per godown/site (new sites get a sheet automatically).
- **Stock everywhere:** item × location matrix, per-site stock, full ledger of every in/out (who, when, why).
- **Challan (transfer):** sender signs with a finger → stock leaves the source ("on the way") → receiver enters what actually arrived, signs → stock lands. Shortages are recorded. Reject or cancel returns the stock. Printable challan.
- **Material used:** cement/steel consumed at site reduces site stock.
- **Cash:** office → supervisor money (credit) and daily expenses (debit). Balance per site. Bulk approve.
- **Site closing:** return list (returnable items like shuttering, tools, fans, mattresses), one-click "return all to godown" challan; site can only be closed when stock is zero and nothing is in transit.
- **Reports:** stock, cash, bills, challans, ledger: on screen, **Excel download**, **Print / Save as PDF** (Hindi prints correctly).
- **3D:** animated construction scene on the login screen only (loads only there, so the app stays fast on cheap phones). No photo uploads, to keep storage small; challan signatures are kept.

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

**Phone par check karna (PC hi server + database):**
- *Phone aur PC ek hi WiFi par:* `START-WINDOWS.bat` ki kaali window mein `PHONE par (same WiFi): http://192.168.x.x:4000` likha aayega, wahi phone mein kholein. Windows Firewall poochhe to **Private networks** par tick karke *Allow* karein.
- *Phone mobile data par (alag network):* `START-WINDOWS.bat` chalu rakhte hue **`START-PHONE-INTERNET.bat`** bhi chalayein. Usme `https://....trycloudflare.com` link aayega, wahi phone mein kholein. Window band = link band. Ye link koi bhi khol sakta hai, isliye demo passwords badal lein aur kaam ke baad window band kar dein.
- PC chalu aur sleep mode se bahar rehna chahiye.

**Mac / Linux:** `npm install && npm run build && npm run local:demo`

Saara data `.localdb` folder mein rehta hai. Sab kuch shuru se karna ho to server band karke `.localdb` folder delete kar dein.
Naya code (update) daalne ke baad bas `START-WINDOWS.bat` chalayein: website har baar apne aap dobara build hoti hai. Purana data rakhna ho to purane folder ka `.localdb` folder naye folder mein copy kar lein.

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
