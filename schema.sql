-- Reference schema (created automatically by server.js at runtime)
-- You may run this manually if needed.

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT UNIQUE,
  role TEXT DEFAULT 'Operator',
  password_hash TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  so_number TEXT,
  client_name TEXT,
  product_name TEXT,
  quantity INTEGER,
  order_date TEXT,
  status TEXT DEFAULT 'Pending'
);

CREATE TABLE order_stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  stage TEXT,
  patch_id TEXT,
  generated_by TEXT,
  status TEXT DEFAULT 'Waiting',
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  stage TEXT,
  action TEXT,
  cell_ref TEXT,
  result TEXT,
  user_email TEXT,
  timestamp TEXT DEFAULT (datetime('now'))
);

CREATE TABLE inner_split (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  patch_no TEXT,
  hdw_inner TEXT,
  quantity INTEGER,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
