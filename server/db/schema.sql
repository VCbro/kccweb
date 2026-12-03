-- BuildStock schema (idempotent: safe to run on every start)

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  username        TEXT NOT NULL UNIQUE,
  phone           TEXT,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('super_admin','admin','site_incharge')),
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  token_version   INT NOT NULL DEFAULT 0,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Godowns and sites share one table: both hold stock
CREATE TABLE IF NOT EXISTS locations (
  id          SERIAL PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('godown','site')),
  name        TEXT NOT NULL,
  address     TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closing','closed')),
  start_date  DATE,
  closed_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS site_assignments (
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, location_id)
);

CREATE TABLE IF NOT EXISTS items (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  name_hi     TEXT,
  category    TEXT NOT NULL,
  unit        TEXT NOT NULL,
  returnable  BOOLEAN NOT NULL DEFAULT TRUE, -- shuttering/tools come back, cement is consumed
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, category)
);

CREATE TABLE IF NOT EXISTS stock (
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  qty         NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  PRIMARY KEY (location_id, item_id)
);

-- Every stock change is written here: a full ledger
CREATE TABLE IF NOT EXISTS stock_movements (
  id          SERIAL PRIMARY KEY,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  change      NUMERIC(14,3) NOT NULL,
  balance     NUMERIC(14,3) NOT NULL,
  reason      TEXT NOT NULL, -- receipt | transfer_out | transfer_in | transfer_return | usage | adjustment
  ref_type    TEXT,
  ref_id      INT,
  note        TEXT,
  user_id     INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mov_loc ON stock_movements(location_id, created_at DESC);

-- Files (bill photos, signatures). Stored on disk or in Supabase Storage.
CREATE TABLE IF NOT EXISTS files (
  id          SERIAL PRIMARY KEY,
  storage_key TEXT NOT NULL UNIQUE,
  mime        TEXT NOT NULL,
  size        INT NOT NULL,
  location_id INT REFERENCES locations(id) ON DELETE SET NULL,
  uploaded_by INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Material coming from a supplier (with bill)
CREATE TABLE IF NOT EXISTS receipts (
  id          SERIAL PRIMARY KEY,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  receipt_date DATE NOT NULL,
  bill_no     TEXT,
  supplier    TEXT NOT NULL,
  vehicle_no  TEXT,
  amount      NUMERIC(14,2),
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by  INT NOT NULL REFERENCES users(id),
  approved_by INT REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  reject_reason TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS receipt_items (
  id          SERIAL PRIMARY KEY,
  receipt_id  INT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES items(id),
  qty         NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  rate        NUMERIC(14,2)
);
CREATE TABLE IF NOT EXISTS receipt_files (
  receipt_id  INT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  file_id     INT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  PRIMARY KEY (receipt_id, file_id)
);

-- Movement of stock between godowns and sites, with sign + approve
CREATE TABLE IF NOT EXISTS transfers (
  id              SERIAL PRIMARY KEY,
  from_location_id INT NOT NULL REFERENCES locations(id),
  to_location_id  INT NOT NULL REFERENCES locations(id),
  status          TEXT NOT NULL DEFAULT 'in_transit' CHECK (status IN ('in_transit','received','rejected','cancelled')),
  vehicle_no      TEXT,
  note            TEXT,
  sent_by         INT NOT NULL REFERENCES users(id),
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  sender_signature_file INT REFERENCES files(id),
  received_by     INT REFERENCES users(id),
  received_at     TIMESTAMPTZ,
  receiver_signature_file INT REFERENCES files(id),
  receive_note    TEXT,
  CHECK (from_location_id <> to_location_id)
);
CREATE TABLE IF NOT EXISTS transfer_items (
  id          SERIAL PRIMARY KEY,
  transfer_id INT NOT NULL REFERENCES transfers(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES items(id),
  qty         NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  received_qty NUMERIC(14,3)
);

-- Material used / consumed at a site (cement used, etc.)
CREATE TABLE IF NOT EXISTS usages (
  id          SERIAL PRIMARY KEY,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES items(id),
  qty         NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  usage_date  DATE NOT NULL,
  note        TEXT,
  created_by  INT NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cash: money received from office (credit) and daily expenses (debit)
CREATE TABLE IF NOT EXISTS cash_entries (
  id          SERIAL PRIMARY KEY,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  person_id   INT NOT NULL REFERENCES users(id), -- whose hand the cash is in
  kind        TEXT NOT NULL CHECK (kind IN ('received','expense')),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  entry_date  DATE NOT NULL,
  category    TEXT,
  description TEXT,
  bill_no     TEXT,
  mode        TEXT, -- cash / upi / bank
  file_id     INT REFERENCES files(id),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by  INT NOT NULL REFERENCES users(id),
  approved_by INT REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  reject_reason TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cash_loc ON cash_entries(location_id, entry_date DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity      TEXT,
  entity_id   INT,
  details     JSONB,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at DESC);

-- ===== v2: workers, attendance, upad (advance), one supervisor per site =====

-- Workers (labour) at a site, managed by the site supervisor. daily_rate is visible to admins only.
CREATE TABLE IF NOT EXISTS workers (
  id          SERIAL PRIMARY KEY,
  location_id INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  phone       TEXT,
  trade       TEXT,          -- mistri, mazdoor, helper, carpenter...
  daily_rate  NUMERIC(10,2), -- admin only
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_by  INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_workers_loc ON workers(location_id);

-- One row per worker per day. P=present, H=half day, A=absent, L=leave (raja), O=off/holiday (chhutti)
CREATE TABLE IF NOT EXISTS attendance (
  worker_id   INT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('P','H','A','L','O')),
  marked_by   INT REFERENCES users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (worker_id, day)
);

-- Advance (upad) to a worker is an expense linked to the worker
ALTER TABLE cash_entries ADD COLUMN IF NOT EXISTS worker_id INT REFERENCES workers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_cash_worker ON cash_entries(worker_id);

-- Items typed by hand in a transfer are not deducted from the source (they were never in its stock)
ALTER TABLE transfer_items ADD COLUMN IF NOT EXISTS from_tracked BOOLEAN NOT NULL DEFAULT TRUE;

-- Exactly one supervisor per site (keep the earliest assignment if older data had two)
DELETE FROM site_assignments a USING site_assignments b
  WHERE a.location_id = b.location_id AND a.user_id > b.user_id;
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_supervisor_per_site ON site_assignments(location_id);

-- v3: on/off switches for whole sections (e.g. stock system), set by Main Admin
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by INT REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
