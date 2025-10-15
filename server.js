import express from 'express';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import open from 'open';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(path.join(__dirname, 'data.sqlite'));
db.pragma('journal_mode = WAL');

/** ---------- DB INIT ---------- */
const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT UNIQUE,
  role TEXT DEFAULT 'Operator',
  password_hash TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  so_number TEXT,
  client_name TEXT,
  product_name TEXT,
  quantity INTEGER,
  order_date TEXT,
  status TEXT DEFAULT 'Pending'
);

CREATE TABLE IF NOT EXISTS order_stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  stage TEXT,
  patch_id TEXT,
  generated_by TEXT,
  status TEXT DEFAULT 'Waiting',
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  stage TEXT,
  action TEXT,
  cell_ref TEXT,
  result TEXT,
  user_email TEXT,
  timestamp TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inner_split (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  patch_no TEXT,
  hdw_inner TEXT,
  quantity INTEGER,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`;
db.exec(schema);

const STAGES = ['Printing','Die-Cut','Stripping','Forming','QC','Archived'];
const PREFIX = {
  'Printing': 'PRN',
  'Die-Cut': 'DCT',
  'Stripping': 'STP',
  'Forming': 'FRM',
  'QC': 'QCF',
  'Archived': 'ARC'
};

function ymd() {
  const d = new Date();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${d.getFullYear()}${m}${day}`;
}
function rand6() {
  return Math.random().toString(36).substring(2,8).toUpperCase();
}
function generatePatchID(stagePrefix) {
  return `${ymd()}-${stagePrefix}-${rand6()}`;
}
function logAction(orderId, stage, action, result, user = 'system', cellRef = '-') {
  db.prepare(`INSERT INTO logs(order_id, stage, action, cell_ref, result, user_email) VALUES(?,?,?,?,?,?)`)
    .run(orderId, stage, action, cellRef, result, user);
}

/** Seed: one order with initial stages if empty */
const orderCount = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
if (orderCount === 0) {
  const info = db.prepare(`INSERT INTO orders(so_number, client_name, product_name, quantity, order_date, status)
    VALUES (?,?,?,?, date('now'), 'Pending')`).run(
      'SO-0001', 'Demo Client', '12oz Paper Cup', 10000
    );
  const orderId = info.lastInsertRowid;
  STAGES.forEach((s, i) => {
    db.prepare(`INSERT INTO order_stages(order_id, stage, status) VALUES(?,?,?)`)
      .run(orderId, s, i === 0 ? 'In Progress' : 'Waiting');
  });
  logAction(orderId, 'Printing', 'SEED', 'Created demo order');
}

/** ---------- API ---------- */
app.get('/api/orders', (req,res)=>{
  const rows = db.prepare(`
    SELECT o.*,
      (SELECT stage FROM order_stages WHERE order_id=o.id AND status!='Done' ORDER BY id LIMIT 1) as current_stage
    FROM orders o ORDER BY id DESC
  `).all();
  res.json(rows);
});

app.post('/api/orders', (req,res)=>{
  const { so_number, client_name, product_name, quantity, order_date } = req.body || {};
  if (!so_number || !product_name || !quantity) return res.status(400).json({error:'Missing required fields'});
  const info = db.prepare(`INSERT INTO orders(so_number, client_name, product_name, quantity, order_date, status)
    VALUES (?,?,?,?,?, 'Pending')`).run(so_number, client_name || '', product_name, quantity, order_date || new Date().toISOString().slice(0,10));
  const orderId = info.lastInsertRowid;
  STAGES.forEach((s, i) => {
    db.prepare(`INSERT INTO order_stages(order_id, stage, status) VALUES(?,?,?)`)
      .run(orderId, s, i === 0 ? 'In Progress' : 'Waiting');
  });
  logAction(orderId, 'Printing', 'ORDER_CREATE', `SO=${so_number}`);
  res.json({id: orderId});
});

app.get('/api/stages/:orderId', (req,res)=>{
  const { orderId } = req.params;
  const stages = db.prepare(`SELECT * FROM order_stages WHERE order_id=? ORDER BY id`).all(orderId);
  res.json(stages);
});

// Update a stage: action=status OR action=patch
app.patch('/api/stages/:orderId/:stage', (req,res)=>{
  const { orderId, stage } = req.params;
  const { action, status, user_email } = req.body || {};
  const st = db.prepare(`SELECT * FROM order_stages WHERE order_id=? AND stage=?`).get(orderId, stage);
  if (!st) return res.status(404).json({error:'Stage not found'});

  if (action === 'status') {
    if (!['Waiting','In Progress','Done'].includes(status)) return res.status(400).json({error:'Invalid status'});
    db.prepare(`UPDATE order_stages SET status=?, updated_at=datetime('now') WHERE id=?`).run(status, st.id);
    logAction(orderId, stage, 'STAGE_STATUS', `→ ${status}`, user_email || 'web');
    return res.json({ok:true});
  }
  if (action === 'patch') {
    const patch = generatePatchID(PREFIX[stage] || 'PRC');
    db.prepare(`UPDATE order_stages SET patch_id=?, generated_by=?, updated_at=datetime('now') WHERE id=?`)
      .run(patch, user_email || 'web', st.id);
    logAction(orderId, stage, 'PATCH_GENERATE', patch, user_email || 'web', 'Patch');
    return res.json({patch_id: patch});
  }
  return res.status(400).json({error:'Unknown action'});
});

// Move to next stage: only if current stage is Done
app.post('/api/moveNext/:orderId', (req,res)=>{
  const { orderId } = req.params;
  const notDone = db.prepare(`SELECT * FROM order_stages WHERE order_id=? AND status!='Done' ORDER BY id LIMIT 1`).get(orderId);
  if (!notDone) {
    db.prepare(`UPDATE orders SET status='Done' WHERE id=?`).run(orderId);
    logAction(orderId, 'Archived', 'ORDER_COMPLETE', 'All stages complete');
    return res.json({msg: 'Order already complete'});
  }
  if (notDone.status !== 'Done') return res.status(400).json({error:`Current stage "${notDone.stage}" is not Done`});

  const currentIndex = STAGES.indexOf(notDone.stage);
  const nextStage = STAGES[currentIndex + 1];
  if (!nextStage) {
    // No next stage; mark order done
    db.prepare(`UPDATE orders SET status='Done' WHERE id=?`).run(orderId);
    logAction(orderId, 'Archived', 'ORDER_COMPLETE', 'No next stage');
    return res.json({msg:'Archived'});
  }
  // Set next stage to In Progress
  db.prepare(`UPDATE order_stages SET status='In Progress', updated_at=datetime('now') WHERE order_id=? AND stage=?`)
    .run(orderId, nextStage);
  logAction(orderId, nextStage, 'MOVE_NEXT', 'Started');
  res.json({msg:`Moved to ${nextStage}`});
});

app.get('/api/logs/:orderId', (req,res)=>{
  const { orderId } = req.params;
  const rows = db.prepare(`SELECT * FROM logs WHERE order_id=? ORDER BY id DESC`).all(orderId);
  res.json(rows);
});

// Serve UI
app.get('/', (req,res)=>{
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, async ()=>{
  console.log(`Server listening on http://localhost:${PORT}`);
  // Try to open default browser on start (optional)
  try { await open(`http://localhost:${PORT}`); } catch {}
});
