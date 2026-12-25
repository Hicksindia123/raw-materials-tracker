// Backend regression test: runs backend/Setup.gs + Code.gs against a mock Apps Script runtime.
// Usage: node tests/backend-harness.js
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const path = require('path');

const ROOT = process.argv[2] || path.join(__dirname, '..');
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const OWNER = 'owner@example.com';

// ---------- Mock sheets ----------
class Range {
  constructor(sh, r, c, nr, nc) {
    if (r < 1 || c < 1 || r + nr - 1 > sh.maxRows || c + nc - 1 > sh.maxCols)
      throw new Error(`Range out of bounds ${sh.name} r${r} c${c} ${nr}x${nc} (max ${sh.maxRows}x${sh.maxCols})`);
    Object.assign(this, { sh, r, c, nr, nc });
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const v = (this.sh.cells[this.r - 1 + i] || [])[this.c - 1 + j];
        row.push(v === undefined ? '' : v);
      }
      out.push(row);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error('setValues dimension mismatch');
    vals.forEach((row, i) => row.forEach((v, j) => this.sh.set(this.r + i, this.c + j, v)));
    return this;
  }
  setValue(v) { this.sh.set(this.r, this.c, v); return this; }
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setDataValidation() { return this; }
}
class Sheet {
  constructor(name) { this.name = name; this.cells = []; this.maxRows = 1000; this.maxCols = 26; }
  set(r, c, v) {
    // Mimic Sheets: the string "TRUE"/"FALSE" typed into a cell becomes a boolean.
    if (v === 'TRUE') v = true; if (v === 'FALSE') v = false;
    (this.cells[r - 1] = this.cells[r - 1] || [])[c - 1] = v;
  }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getLastRow() {
    for (let i = this.cells.length - 1; i >= 0; i--)
      if ((this.cells[i] || []).some(v => v !== '' && v !== undefined && v !== null)) return i + 1;
    return 0;
  }
  getLastColumn() { let m = 0; this.cells.forEach(r => (r || []).forEach((v, j) => { if (v !== '' && v != null) m = Math.max(m, j + 1); })); return m; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(after, n) { this.maxCols += n; }
  deleteColumns(start, n) { this.maxCols -= n; this.cells.forEach(r => r && r.splice(start - 1, n)); }
  insertRowsAfter(after, n) { this.maxRows += n; }
  appendRow(vals) { const r = this.getLastRow() + 1; if (r > this.maxRows) this.maxRows = r; vals.forEach((v, j) => this.set(r, j + 1, v)); }
  setFrozenRows() {}
  autoResizeColumns() {}
}
const sheets = [new Sheet('Sheet1')];
const ss = {
  getSheetByName: n => sheets.find(s => s.name === n) || null,
  insertSheet: (n, idx) => { const s = new Sheet(n); sheets.splice(idx, 0, s); return s; },
  getSheets: () => sheets.slice(),
  deleteSheet: s => sheets.splice(sheets.indexOf(s), 1),
};
const dv = { requireValueInList() { return dv; }, setAllowInvalid() { return dv; }, build() { return {}; } };

// ---------- Mock services ----------
let fetchCount = 0;
let alerts = [];
const cacheStore = {};
let activeUser = OWNER;
let propStore = { CLIENT_ID };
const ctx = {
  console,
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ss, newDataValidation: () => dv, flush() {},
    getUi: () => ({ alert: m => alerts.push(m) }),
  },
  Session: { getScriptTimeZone: () => 'Asia/Kolkata', getActiveUser: () => ({ getEmail: () => activeUser }) },
  Logger: { log() {} },
  Utilities: {
    formatDate(d, tz, fmt) {
      const ist = new Date(d.getTime() + 330 * 60000);
      const p = n => String(n).padStart(2, '0');
      const Y = ist.getUTCFullYear(), M = p(ist.getUTCMonth() + 1), D = p(ist.getUTCDate());
      const h = p(ist.getUTCHours()), m = p(ist.getUTCMinutes()), s = p(ist.getUTCSeconds());
      if (fmt === 'yyyy-MM-dd') return `${Y}-${M}-${D}`;
      if (fmt === 'yyMMddHHmmss') return `${String(Y).slice(2)}${M}${D}${h}${m}${s}`;
      return `${Y}-${M}-${D}T${h}:${m}:${s}+05:30`;
    },
    getUuid: () => crypto.randomUUID(),
    computeDigest: (alg, t) => [...crypto.createHash('sha256').update(t).digest()],
    base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'),
    DigestAlgorithm: { SHA_256: 'SHA_256' },
  },
  CacheService: { getScriptCache: () => ({ get: k => cacheStore[k] || null, put: (k, v) => { cacheStore[k] = v; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'CLIENT_ID' ? CLIENT_ID : null), getProperties: () => propStore }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }),
  },
  UrlFetchApp: {
    fetch(url) {
      fetchCount++;
      const tok = decodeURIComponent(url.split('id_token=')[1]);
      // Token format for tests: "<kind>|<email>|<padding>"
      const [kind, email] = tok.split('|');
      const now = Math.floor(Date.now() / 1000);
      const base = { aud: CLIENT_ID, iss: 'https://accounts.google.com', email, email_verified: 'true', exp: String(now + 3600) };
      const bodies = {
        good: base,
        wrongaud: { ...base, aud: 'someone-else.apps.googleusercontent.com' },
        expired: { ...base, exp: String(now - 10) },
        unverified: { ...base, email_verified: 'false' },
        badiss: { ...base, iss: 'evil.example.com' },
      };
      const body = bodies[kind];
      return { getResponseCode: () => (body ? 200 : 400), getContentText: () => JSON.stringify(body || { error: 'invalid_token' }) };
    },
  },
};
vm.createContext(ctx);
for (const f of ['Setup.gs', 'Code.gs']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'backend', f), 'utf8'), ctx, { filename: f });

// ---------- Test helpers ----------
let pass = 0, fail = 0;
const tok = (email, kind = 'good') => `${kind}|${email}|padding-padding-padding`;
function call(action, payload, token) {
  const out = ctx.doPost({ postData: { contents: JSON.stringify({ action, token, payload }) } });
  return JSON.parse(out.getContent());
}
function check(name, cond, extra) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}
const ok = (name, r) => { check(name, r.ok === true, r); return r.data; };
const err = (name, r, code) => check(name, r.ok === false && r.error.code === code, r);

// ---------- Scenario ----------
ctx.setupSheets();
check('8 tabs created, Sheet1 removed', sheets.map(s => s.name).join(',') === Object.keys(ctx.SCHEMA).join(','), sheets.map(s => s.name));
check('owner seeded as Admin', JSON.stringify(ss.getSheetByName('Users').getRange(2, 1, 1, 4).getValues()[0]) === JSON.stringify([OWNER, 'Owner', 'Admin', true]));
ctx.setupSheets(); // idempotent re-run
check('re-run keeps one user row', ss.getSheetByName('Users').getLastRow() === 2);

// Upgrade path: simulate an old Orders tab without updated_at
const ord = ss.getSheetByName('Orders');
ord.cells[0].pop(); ord.maxCols = 12;
ctx.setupSheets();
check('old Orders tab upgraded with updated_at', ord.getRange(1, 13).getValue() === 'updated_at' && ord.maxCols === 13);

ctx.seedSampleData();
const A = tok(OWNER);

// Auth / deny path
err('no token', call('whoami', {}, undefined), 'UNAUTHENTICATED');
err('garbage token', call('whoami', {}, 'x'.repeat(40)), 'UNAUTHENTICATED');
err('wrong audience', call('whoami', {}, tok(OWNER, 'wrongaud')), 'UNAUTHENTICATED');
err('expired', call('whoami', {}, tok(OWNER, 'expired')), 'UNAUTHENTICATED');
err('unverified email', call('whoami', {}, tok(OWNER, 'unverified')), 'UNAUTHENTICATED');
err('bad issuer', call('whoami', {}, tok(OWNER, 'badiss')), 'UNAUTHENTICATED');
const stranger = tok('stranger@example.com');
const w = ok('stranger whoami works', call('whoami', {}, stranger));
check('stranger has null role', w.role === null && w.roles.length === 0, w);
for (const a of Object.keys(ctx.ACTIONS).filter(a => a !== 'whoami'))
  err('stranger denied ' + a, call(a, { variant: '401R' }, stranger), 'FORBIDDEN');
err('unknown action', call('dropTables', {}, A), 'BAD_REQUEST');
err('proto action', call('__proto__', {}, A), 'BAD_REQUEST');

// Token cache
const before = fetchCount; call('whoami', {}, A); call('whoami', {}, A);
check('token verification cached', fetchCount - before <= 1, fetchCount - before);

// Admin sets up users
const me = ok('admin whoami', call('whoami', {}, A));
check('admin role', me.role === 'Admin', me);
ok('add replacement user', call('upsertUser', { email: 'Rep@Example.com', name: 'Ravi', role: 'Replacement' }, A));
ok('add production user', call('upsertUser', { email: 'prod@example.com', name: 'Pooja', role: 'Production' }, A));
ok('add purchase user', call('upsertUser', { email: 'nitin@example.com', name: 'Nitin', role: 'Purchase' }, A));
ok('add 2nd role', call('upsertUser', { email: 'rep@example.com', role: 'Production' }, A));
err('cannot remove own admin', call('upsertUser', { email: OWNER, role: 'Admin', active: false }, A), 'CONFLICT');
err('bad role', call('upsertUser', { email: 'x@example.com', role: 'God' }, A), 'BAD_REQUEST');
const R = tok('rep@example.com'), P = tok('prod@example.com'), N = tok('nitin@example.com');
const rw = ok('rep whoami', call('whoami', {}, R));
check('email case-insensitive + two roles', rw.roles.join() === 'Replacement,Production', rw);

// Role boundaries
err('purchase cannot read replacement', call('getReplacementStock', { variant: '401R' }, N), 'FORBIDDEN');
err('production cannot compute shortage', call('computeShortage', { variant: '401R' }, P), 'FORBIDDEN');
err('replacement cannot list orders', call('listOrders', {}, R), 'FORBIDDEN');
err('purchase cannot add users', call('upsertUser', { email: 'a@b.co', role: 'Admin' }, N), 'FORBIDDEN');
ok('purchase can list products', call('listProducts', {}, N));

// Shortage = Build Plan worked example
let s = ok('compute shortage', call('computeShortage', { variant: '401R' }, A));
const q = () => Object.fromEntries(s.rows.map(r => [r.material_name, r.order_qty]));
check('worked example 50/0/120/0/150', JSON.stringify(q()) === JSON.stringify({ 'PCB with Sensor': 50, 'PCB without Sensor': 0, Body: 120, 'Body-Cap': 0, Tip: 150 }), q());
alerts = []; ctx.selfTest();
check('selfTest all green', alerts[0] && !alerts[0].includes('✘'), alerts[0]);

// Replacement ledger
let r1 = ok('rep IN', call('addReplacementEntry', { variant: '401R', material_id: 'M-401R-BODY', direction: 'in', qty: '20' }, R));
check('net after IN = 120', r1.stock.net === 120, r1.stock);
err('OUT more than stock', call('addReplacementEntry', { variant: '401R', material_id: 'M-401R-BODY', direction: 'OUT', qty: 121 }, R), 'CONFLICT');
err('negative qty', call('addReplacementEntry', { variant: '401R', material_id: 'M-401R-BODY', direction: 'IN', qty: -5 }, R), 'BAD_REQUEST');
err('material of wrong variant', call('addReplacementEntry', { variant: '401R', material_id: 'NOPE', direction: 'IN', qty: 1 }, R), 'NOT_FOUND');
err('unknown variant', call('getReplacementStock', { variant: '999X' }, R), 'NOT_FOUND');
let u = ok('undo own entry', call('reverseReplacementEntry', { entry_id: r1.entry.entry_id }, R));
check('net back to 100', u.stock.net === 100, u.stock);
err('double undo', call('reverseReplacementEntry', { entry_id: r1.entry.entry_id }, R), 'CONFLICT');
err('undo an undo', call('reverseReplacementEntry', { entry_id: u.entry.entry_id }, R), 'CONFLICT');
const rs = ok('replacement stock', call('getReplacementStock', { variant: '401R' }, R));
check('today entries listed, newest first', rs.todayEntries.length === 7 && rs.todayEntries[0].reverses === r1.entry.entry_id && rs.todayEntries[1].can_undo === false, rs.todayEntries);
check('cannot undo others\' entries (flag)', rs.todayEntries.filter(e => e.email === OWNER).every(e => e.can_undo === false), rs.todayEntries);
const rsA = ok('admin replacement stock', call('getReplacementStock', { variant: '401R' }, A));
check('admin can undo seeded entries (flag)', rsA.todayEntries.filter(e => e.email === OWNER).every(e => e.can_undo === true));
err('rep cannot undo seeded entry of someone else', call('reverseReplacementEntry', { entry_id: 'R-0003' }, R), 'FORBIDDEN');

// Production snapshots
let ps = ok('prod stock', call('getProductionStock', { variant: '401R' }, P));
check('prod prefilled', ps.materials.find(m => m.material_id === 'M-401R-TIP').on_hand_qty === 350, ps);
err('duplicate material in counts', call('submitProductionCount', { variant: '401R', counts: [{ material_id: 'M-401R-TIP', on_hand_qty: 1 }, { material_id: 'M-401R-TIP', on_hand_qty: 2 }] }, P), 'BAD_REQUEST');
ps = ok('submit count', call('submitProductionCount', { variant: '401R', counts: [{ material_id: 'M-401R-TIP', on_hand_qty: 350 }] }, P));
const lastPC = ss.getSheetByName('ProductionCount').getRange(ss.getSheetByName('ProductionCount').getLastRow(), 1, 1, 7).getValues()[0];
check('later count is not opening', lastPC[6] === false, lastPC);

// Targets & orders
ok('set target', call('setTarget', { variant: '401R', units: 400 }, A));
const activeTargets = ss.getSheetByName('Targets').getRange(2, 1, ss.getSheetByName('Targets').getLastRow() - 1, 4).getValues().filter(r => r[3] === true);
check('only one active target', activeTargets.length === 1, activeTargets);
err('fractional target', call('setTarget', { variant: '401R', units: 1.5 }, A), 'BAD_REQUEST');
const g = ok('generate orders', call('generateOrders', { variant: '401R' }, A));
check('3 orders created', g.created.length === 3 && g.created.every(o => o.status === 'New'), g.created);
const g2 = ok('generate again', call('generateOrders', { variant: '401R' }, A));
check('second press creates nothing', g2.created.length === 0, g2.created);
s = ok('shortage after ordering', call('computeShortage', { variant: '401R' }, A));
check('on_order absorbs shortage', s.shortage_count === 0 && s.rows.find(r => r.material_name === 'Tip').on_order === 150, s.rows);

// Purchase pipeline
let lo = ok('list orders', call('listOrders', {}, N));
const tipOrder = lo.orders.find(o => o.material_name === 'Tip');
check('order enriched', tipOrder.variant === '401R' && tipOrder.outstanding_qty === 150, tipOrder);
let o = ok('place order', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { status: 'Order placed', supplier: 'Acme' } }, N));
check('status updated + audit', o.status === 'Order placed' && o.supplier === 'Acme' && o.updated_by === 'nitin@example.com' && o.updated_at, o);
err('cannot set Goods received by hand', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { status: 'Goods received' } }, N), 'BAD_REQUEST');
err('bad pi_url', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { pi_url: 'javascript:alert(1)' } }, N), 'BAD_REQUEST');
err('bad date', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { dispatch_date: '24/12/2026' } }, N), 'BAD_REQUEST');
err('non-editable field', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { order_qty: 1 } }, N), 'BAD_REQUEST');
ok('unable → retry', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { status: 'Unable to get parts' } }, N));
o = ok('PI received', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { status: 'PI received', pi_no: 'PI-77', pi_url: 'https://drive.google.com/file/d/abc', dispatch_date: '2026-12-28' } }, N));
check('PI fields saved as text', o.pi_no === 'PI-77' && o.dispatch_date === '2026-12-28', o);

o = ok('partial receipt', call('receiveGoods', { order_id: tipOrder.order_id, qty: 100 }, N));
check('partial: 100 received, 50 outstanding', o.status === 'Goods received' && o.received_qty === 100 && o.outstanding_qty === 50, o);
err('over-receipt', call('receiveGoods', { order_id: tipOrder.order_id, qty: 51 }, N), 'CONFLICT');
const tipLine = (rep) => rep.variants.find(v => v.variant === '401R').materials.find(m => m.material_name === 'Tip');
let rep = ok('stock report', call('getStockReport', {}, A));
check('report: 100 awaiting hand-over, 50 still on order', tipLine(rep).awaiting_handover === 100 && tipLine(rep).on_order === 50 && tipLine(rep).production === 350 && tipLine(rep).replacement === 300, tipLine(rep));
err('purchase cannot read stock report', call('getStockReport', {}, N), 'FORBIDDEN');
err('cannot move back after receipt', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { status: 'Dispatched' } }, N), 'CONFLICT');

let h = ok('handover partial', call('handoverToProduction', { variant: '401R' }, A));
check('100 tips handed, order not closed', h.handed.length === 1 && h.handed[0].qty === 100 && h.closed_orders.length === 0, h);
ps = ok('prod after handover', call('getProductionStock', { variant: '401R' }, P));
check('production tip = 450', ps.materials.find(m => m.material_id === 'M-401R-TIP').on_hand_qty === 450, ps.materials);
rep = ok('stock report after hand-over', call('getStockReport', {}, A));
check('report after hand-over: production 450, nothing awaiting', tipLine(rep).production === 450 && tipLine(rep).awaiting_handover === 0 && tipLine(rep).on_order === 50 && tipLine(rep).available === 750, tipLine(rep));
s = ok('shortage mid-pipeline', call('computeShortage', { variant: '401R' }, A));
check('tip still covered (450+300 avail, 50 on order)', s.rows.find(r => r.material_name === 'Tip').order_qty === 0 && s.rows.find(r => r.material_name === 'Tip').on_order === 50, s.rows.find(r => r.material_name === 'Tip'));

ok('rest received', call('receiveGoods', { order_id: tipOrder.order_id, qty: 50 }, N));
h = ok('handover rest', call('handoverToProduction', { variant: '401R' }, A));
check('order closed', h.closed_orders.includes(tipOrder.order_id), h);
h = ok('handover nothing left', call('handoverToProduction', { variant: '401R' }, A));
check('empty handover', h.handed.length === 0, h);
err('closed order locked', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { supplier: 'X' } }, N), 'CONFLICT');
ok('closed order note ok', call('updateOrderStatus', { order_id: tipOrder.order_id, fields: { note: 'done' } }, N));

// Admin catalog
const np = ok('new product', call('upsertProduct', { category: 'Digital Thermometer', variant: '402R' }, A));
err('duplicate variant', call('upsertProduct', { category: 'X', variant: '402r' }, A), 'CONFLICT');
err('rename variant', call('upsertProduct', { product_id: np.product_id, category: 'X', variant: '403R' }, A), 'CONFLICT');
const nm = ok('new material', call('upsertMaterial', { variant: '402R', material_name: 'Body', unit_per_product: 1 }, A));
err('duplicate material name', call('upsertMaterial', { variant: '402R', material_name: 'body', unit_per_product: 1 }, A), 'CONFLICT');
ok('edit upp', call('upsertMaterial', { material_id: nm.material_id, variant: '402R', material_name: 'Body', unit_per_product: 2 }, A));
const ml = ok('list 402R materials', call('listMaterials', { variant: '402R' }, R));
check('upp edited', ml.length === 1 && ml[0].unit_per_product === 2, ml);
s = ok('shortage without target', call('computeShortage', { variant: '402R' }, A));
check('no target → null, no orders', s.target_units === null && s.shortage_count === 0, s);
err('generate without target', call('generateOrders', { variant: '402R' }, A), 'CONFLICT');

// Robustness
err('payload array', call('listProducts', [], A), 'BAD_REQUEST');
check('non-JSON body', JSON.parse(ctx.doPost({ postData: { contents: 'not json' } }).getContent()).error.code === 'BAD_REQUEST');
check('doGet health', JSON.parse(ctx.doGet().getContent()).ok === true);
// Client ID lookup
let health = JSON.parse(ctx.doGet().getContent()).data;
check('health shows property source', health.client_id_source === 'script property "CLIENT_ID"' && health.version === '1.1.0', health);
propStore = { ' client_id ': `"${CLIENT_ID}" ` };
cacheStore && Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
ok('mistyped property name/value still works', call('whoami', {}, tok(OWNER)));
propStore = {};
Object.keys(cacheStore).forEach(k => delete cacheStore[k]);
health = JSON.parse(ctx.doGet().getContent()).data;
check('no property → Code.gs default', health.client_id_source === 'Code.gs default' && health.client_id.startsWith('192631701899'), health);
err('default rejects tokens for another client', call('whoami', {}, tok(OWNER)), 'UNAUTHENTICATED');
propStore = { CLIENT_ID };
Object.keys(cacheStore).forEach(k => delete cacheStore[k]);

// Corrupt a header → CONFIG, not INTERNAL
ss.getSheetByName('Targets').set(1, 2, 'oops');
err('header drift detected', call('listTargets', {}, A), 'CONFIG');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
