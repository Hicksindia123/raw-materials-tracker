/**
 * Raw Materials Tracking System — Phase 1 backend (Apps Script Web App).
 *
 * The browser asks, this script decides. Every request:
 *   1. verifies the Google ID token (issuer, audience = our Client ID, expiry, verified email)
 *   2. looks the email up in the Users tab to find its role(s)
 *   3. runs the action only if one of those roles allows it (Admin is allowed everything)
 *
 * Request  (POST, Content-Type: text/plain):  {"action": "...", "token": "<ID token>", "payload": {...}}
 * Response (always HTTP 200, JSON):           {"ok": true, "data": ...}
 *                                          or {"ok": false, "error": {"code": "...", "message": "..."}}
 * Error codes: UNAUTHENTICATED (sign in again), FORBIDDEN, BAD_REQUEST, NOT_FOUND, CONFLICT,
 *              BUSY (retry), CONFIG (setup problem), INTERNAL.
 *
 * Needs Setup.gs in the same project (SCHEMA, ROLES, DIRECTIONS, ORDER_STATUSES, TEXT_COLUMNS).
 * Config: Project Settings → Script properties → CLIENT_ID = your OAuth Client ID.
 */

var API_VERSION = '1.1.0';
var TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
var TOKEN_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
var TOKEN_CACHE_SECONDS = 300;
var LOCK_WAIT_MS = 20000;
var MAX_QTY = 10000000;
var MAX_COUNTS_PER_SUBMIT = 200;

var S = {
  NEW: 'New', PLACED: 'Order placed', UNABLE: 'Unable to get parts', PI: 'PI received',
  DISPATCHED: 'Dispatched', EXPECTED: 'Expected shipment', RECEIVED: 'Goods received',
  HANDED: 'Handed to production'
};

/** Statuses Purchase may set by hand. The last two are set by receiveGoods / handoverToProduction. */
var MANUAL_STATUSES = [S.NEW, S.PLACED, S.UNABLE, S.PI, S.DISPATCHED, S.EXPECTED];

var ANY_ROLE = ['Admin', 'Replacement', 'Production', 'Purchase'];

/**
 * The API. roles = who may call it (Admin always may; null = any valid Google sign-in).
 * write = runs inside a script lock so simultaneous writes can't race.
 */
var ACTIONS = {
  whoami:                  { roles: null,            write: false, fn: whoami_ },
  listProducts:            { roles: ANY_ROLE,        write: false, fn: listProducts_ },
  listMaterials:           { roles: ANY_ROLE,        write: false, fn: listMaterials_ },

  getReplacementStock:     { roles: ['Replacement'], write: false, fn: getReplacementStock_ },
  addReplacementEntry:     { roles: ['Replacement'], write: true,  fn: addReplacementEntry_ },
  reverseReplacementEntry: { roles: ['Replacement'], write: true,  fn: reverseReplacementEntry_ },

  getProductionStock:      { roles: ['Production'],  write: false, fn: getProductionStock_ },
  submitProductionCount:   { roles: ['Production'],  write: true,  fn: submitProductionCount_ },

  listTargets:             { roles: ['Admin'],       write: false, fn: listTargets_ },
  setTarget:               { roles: ['Admin'],       write: true,  fn: setTarget_ },
  computeShortage:         { roles: ['Admin'],       write: false, fn: computeShortage_ },
  generateOrders:          { roles: ['Admin'],       write: true,  fn: generateOrders_ },
  handoverToProduction:    { roles: ['Admin'],       write: true,  fn: handoverToProduction_ },
  getStockReport:          { roles: ['Admin'],       write: false, fn: getStockReport_ },

  listOrders:              { roles: ['Purchase'],    write: false, fn: listOrders_ },
  updateOrderStatus:       { roles: ['Purchase'],    write: true,  fn: updateOrderStatus_ },
  receiveGoods:            { roles: ['Purchase'],    write: true,  fn: receiveGoods_ },

  listUsers:               { roles: ['Admin'],       write: false, fn: listUsers_ },
  upsertUser:              { roles: ['Admin'],       write: true,  fn: upsertUser_ },
  upsertProduct:           { roles: ['Admin'],       write: true,  fn: upsertProduct_ },
  upsertMaterial:          { roles: ['Admin'],       write: true,  fn: upsertMaterial_ }
};

/* ============================================================================
 * Entry points
 * ========================================================================== */

function doPost(e) {
  memo_ = {};
  try {
    var req = parseRequest_(e);
    var email = verifyIdToken(req.token);

    var def = Object.prototype.hasOwnProperty.call(ACTIONS, req.action) ? ACTIONS[req.action] : null;
    if (!def) throw apiError_('BAD_REQUEST', 'Unknown action "' + req.action + '".');

    var user = getUser_(email);
    if (def.roles) authorize_(user, def.roles);

    var run = function () { return def.fn(req.payload, user); };
    var data = def.write ? withLock_(run) : run();
    return json_({ ok: true, data: data });
  } catch (err) {
    return json_({ ok: false, error: toApiError_(err) });
  }
}

/**
 * Health check: open the /exec URL in a browser to confirm the deployment is live.
 * Shows which Client ID it checks tokens against (public anyway); no Sheet data.
 */
function doGet() {
  var cfg = clientIdConfig_();
  return json_({ ok: true, data: {
    service: 'raw-materials-tracker', version: API_VERSION, time: nowIso_(),
    client_id: cfg.id ? cfg.id.slice(0, 16) + '…' : null, client_id_source: cfg.source
  } });
}

function parseRequest_(e) {
  var raw = e && e.postData && e.postData.contents;
  if (!raw) throw apiError_('BAD_REQUEST', 'Empty request body.');

  var body;
  try { body = JSON.parse(raw); } catch (x) { throw apiError_('BAD_REQUEST', 'Request body is not valid JSON.'); }
  if (!body || typeof body !== 'object') throw apiError_('BAD_REQUEST', 'Request body must be a JSON object.');
  if (typeof body.action !== 'string' || !body.action) throw apiError_('BAD_REQUEST', 'action is required.');

  var payload = body.payload == null ? {} : body.payload;
  if (typeof payload !== 'object' || Array.isArray(payload)) throw apiError_('BAD_REQUEST', 'payload must be an object.');

  return { action: body.action, token: body.token, payload: payload };
}

/* ============================================================================
 * Authentication and authorization
 * ========================================================================== */

/**
 * Validates a Google ID token with Google's tokeninfo endpoint and returns the verified,
 * lower-cased email. Results are cached briefly (never past the token's expiry) so a burst
 * of calls doesn't re-verify the same token every time.
 */
function verifyIdToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
    throw apiError_('UNAUTHENTICATED', 'Missing or malformed sign-in token. Please sign in again.');
  }

  var cache = CacheService.getScriptCache();
  var cacheKey = 'tok_' + sha256_(token);
  var cached = cache.get(cacheKey);
  if (cached) return cached;

  var res = UrlFetchApp.fetch(TOKENINFO_URL + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw apiError_('UNAUTHENTICATED', 'Sign-in token is invalid or expired. Please sign in again.');
  }

  var info = JSON.parse(res.getContentText());
  var now = Math.floor(Date.now() / 1000);
  var exp = Number(info.exp);
  var email = lower_(info.email);

  if (info.aud !== getClientId_()) throw apiError_('UNAUTHENTICATED', 'Sign-in token was issued for a different app.');
  if (TOKEN_ISSUERS.indexOf(info.iss) === -1) throw apiError_('UNAUTHENTICATED', 'Sign-in token has an unknown issuer.');
  if (!(exp > now)) throw apiError_('UNAUTHENTICATED', 'Sign-in token has expired. Please sign in again.');
  if (String(info.email_verified) !== 'true' || !email) {
    throw apiError_('UNAUTHENTICATED', 'Your Google account email is not verified.');
  }

  var ttl = Math.min(exp - now, TOKEN_CACHE_SECONDS);
  if (ttl > 5) cache.put(cacheKey, email, ttl);
  return email;
}

/**
 * The OAuth Client ID tokens must be issued for. It is public (it also ships in the React app),
 * so a default lives here; a CLIENT_ID script property, if set, overrides it (e.g. for a test copy).
 */
var DEFAULT_CLIENT_ID = '192631701899-18524cjion4qq8kc7bnlfl46mo0b5nnk.apps.googleusercontent.com';

/** Returns {id, source}. Tolerates a script-property name typed with odd case, spaces or quotes. */
function clientIdConfig_() {
  var props = PropertiesService.getScriptProperties().getProperties() || {};
  var keys = Object.keys(props);
  for (var i = 0; i < keys.length; i++) {
    var normalized = keys[i].replace(/["'\s]/g, '').toUpperCase();
    if (normalized === 'CLIENT_ID' || normalized === 'CLIENTID') {
      var value = String(props[keys[i]]).replace(/["'\s]/g, '');
      if (value) return { id: value, source: 'script property "' + keys[i] + '"' };
    }
  }
  if (DEFAULT_CLIENT_ID) return { id: DEFAULT_CLIENT_ID, source: 'Code.gs default' };
  return { id: '', source: 'missing' };
}

function getClientId_() {
  var id = clientIdConfig_().id;
  if (!id) throw apiError_('CONFIG', 'Backend is not configured: add the CLIENT_ID script property.');
  return id;
}

/** Active roles for an email. One email may hold several roles (one Users row per role). */
function getUser_(email) {
  var rows = table_('Users').filter(function (u) {
    return lower_(u.email) === email && isTrue_(u.active);
  });
  var roles = [];
  rows.forEach(function (u) {
    if (ROLES.indexOf(u.role) !== -1 && roles.indexOf(u.role) === -1) roles.push(u.role);
  });
  roles.sort(function (a, b) { return ROLES.indexOf(a) - ROLES.indexOf(b); });

  var named = rows.filter(function (u) { return u.name; })[0];
  return {
    email: email,
    name: named ? String(named.name) : '',
    roles: roles,
    isAdmin: roles.indexOf('Admin') !== -1
  };
}

function authorize_(user, allowed) {
  if (!user.roles.length) throw apiError_('FORBIDDEN', 'Your account has no access. Ask an Admin to add you.');
  if (user.isAdmin) return;
  for (var i = 0; i < user.roles.length; i++) {
    if (allowed.indexOf(user.roles[i]) !== -1) return;
  }
  throw apiError_('FORBIDDEN', 'Your role is not allowed to do this.');
}

/** Any valid Google sign-in may ask who it is; role is null when the email isn't listed. */
function whoami_(p, user) {
  return { email: user.email, name: user.name, roles: user.roles, role: user.roles[0] || null };
}

/* ============================================================================
 * Catalog: products and materials (BOM)
 * ========================================================================== */

function listProducts_(p, user) {
  var all = user.isAdmin && p.includeInactive === true;
  return table_('Products')
    .filter(function (x) { return all || isTrue_(x.active); })
    .map(productOut_);
}

/** Materials of one variant. Admin may omit variant to get every material. */
function listMaterials_(p, user) {
  var all = user.isAdmin && p.includeInactive === true;
  if (user.isAdmin && !p.variant) {
    return table_('Materials').filter(function (m) { return all || isTrue_(m.active); }).map(materialOut_);
  }
  var variant = all ? str_(p, 'variant', { required: true, max: 100 }) : requireVariant_(p);
  return materialsOf_(variant, all).map(materialOut_);
}

function activeProducts_() {
  return table_('Products').filter(function (x) { return isTrue_(x.active); });
}

function requireVariant_(p) {
  var variant = str_(p, 'variant', { required: true, max: 100 });
  var ok = activeProducts_().some(function (x) { return String(x.variant) === variant; });
  if (!ok) throw apiError_('NOT_FOUND', 'Unknown or inactive variant "' + variant + '".');
  return variant;
}

function materialsOf_(variant, includeInactive) {
  return table_('Materials').filter(function (m) {
    return String(m.variant) === variant && (includeInactive || isTrue_(m.active));
  });
}

function requireMaterial_(materialId, variant) {
  var m = table_('Materials').filter(function (x) { return String(x.material_id) === materialId; })[0];
  if (!m || String(m.variant) !== variant || !isTrue_(m.active)) {
    throw apiError_('NOT_FOUND', 'Material "' + materialId + '" is not an active material of ' + variant + '.');
  }
  return m;
}

function materialIndex_() {
  var idx = {};
  table_('Materials').forEach(function (m) { idx[String(m.material_id)] = m; });
  return idx;
}

function productOut_(x) {
  return { product_id: String(x.product_id), category: String(x.category), variant: String(x.variant),
           active: isTrue_(x.active) };
}

function materialOut_(m) {
  return { material_id: String(m.material_id), variant: String(m.variant), material_name: String(m.material_name),
           unit_per_product: toNum_(m.unit_per_product), active: isTrue_(m.active) };
}

/* ============================================================================
 * Replacement: append-only IN/OUT ledger
 * ========================================================================== */

/** material_id → { recovered, issued } for one variant. */
function replacementTotals_(variant) {
  var totals = {};
  table_('ReplacementLedger').forEach(function (r) {
    if (String(r.variant) !== variant) return;
    var id = String(r.material_id);
    var t = totals[id] || (totals[id] = { recovered: 0, issued: 0 });
    if (r.direction === 'IN') t.recovered += toNum_(r.qty);
    else if (r.direction === 'OUT') t.issued += toNum_(r.qty);
  });
  return totals;
}

function stockLine_(t) {
  t = t || { recovered: 0, issued: 0 };
  return { recovered: round_(t.recovered), issued: round_(t.issued), net: round_(t.recovered - t.issued) };
}

function getReplacementStock_(p, user) {
  var variant = requireVariant_(p);
  var totals = replacementTotals_(variant);
  var idx = materialIndex_();

  var materials = materialsOf_(variant).map(function (m) {
    return assign_(materialOut_(m), stockLine_(totals[String(m.material_id)]));
  });

  var ledger = table_('ReplacementLedger');
  var undoneBy = {};
  ledger.forEach(function (r) { if (r.reverses) undoneBy[String(r.reverses)] = String(r.entry_id); });

  var today = today_();
  var todayEntries = ledger
    .filter(function (r) { return String(r.variant) === variant && String(r.timestamp).slice(0, 10) === today; })
    .map(function (r) {
      var m = idx[String(r.material_id)];
      return {
        entry_id: String(r.entry_id), timestamp: String(r.timestamp), email: lower_(r.email),
        material_id: String(r.material_id), material_name: m ? String(m.material_name) : '',
        direction: r.direction, qty: toNum_(r.qty), note: String(r.note || ''),
        reverses: String(r.reverses || ''), undone_by: undoneBy[String(r.entry_id)] || '',
        // Mirrors the rules in reverseReplacementEntry_ (all of today's entries here are from today).
        can_undo: !r.reverses && !undoneBy[String(r.entry_id)] && (user.isAdmin || lower_(r.email) === user.email)
      };
    })
    .reverse();

  return { variant: variant, materials: materials, todayEntries: todayEntries };
}

function addReplacementEntry_(p, user) {
  var variant = requireVariant_(p);
  var materialId = str_(p, 'material_id', { required: true, max: 100 });
  requireMaterial_(materialId, variant);

  var direction = str_(p, 'direction', { required: true, max: 3 }).toUpperCase();
  if (DIRECTIONS.indexOf(direction) === -1) throw bad_('direction must be IN or OUT.');
  var qty = num_(p, 'qty', { positive: true });
  var note = str_(p, 'note', { max: 200 });

  var before = stockLine_(replacementTotals_(variant)[materialId]);
  if (direction === 'OUT' && qty > before.net) {
    throw apiError_('CONFLICT', 'Only ' + before.net + ' in Replacement stock, so ' + qty + ' cannot be issued.');
  }

  var entry = {
    entry_id: newId_('R'), timestamp: nowIso_(), email: user.email, variant: variant,
    material_id: materialId, direction: direction, qty: qty, note: note, reverses: ''
  };
  appendRows_('ReplacementLedger', [entry]);

  return { entry: entry, stock: assign_({ material_id: materialId }, stockLine_(replacementTotals_(variant)[materialId])) };
}

/**
 * Undo = a new, opposite entry that points at the original (the ledger is never edited).
 * Replacement users may undo only their own entries from today; Admin may undo any.
 */
function reverseReplacementEntry_(p, user) {
  var entryId = str_(p, 'entry_id', { required: true, max: 100 });
  var ledger = table_('ReplacementLedger');
  var orig = ledger.filter(function (r) { return String(r.entry_id) === entryId; })[0];

  if (!orig) throw apiError_('NOT_FOUND', 'Entry "' + entryId + '" not found.');
  if (orig.reverses) throw apiError_('CONFLICT', 'This entry is itself an undo and cannot be undone.');
  if (ledger.some(function (r) { return String(r.reverses) === entryId; })) {
    throw apiError_('CONFLICT', 'This entry has already been undone.');
  }
  if (!user.isAdmin) {
    if (lower_(orig.email) !== user.email) throw apiError_('FORBIDDEN', 'You can only undo your own entries.');
    if (String(orig.timestamp).slice(0, 10) !== today_()) {
      throw apiError_('CONFLICT', 'Only today\'s entries can be undone. Ask an Admin for older corrections.');
    }
  }

  var variant = String(orig.variant);
  var materialId = String(orig.material_id);
  var qty = toNum_(orig.qty);
  var direction = orig.direction === 'IN' ? 'OUT' : 'IN';

  var before = stockLine_(replacementTotals_(variant)[materialId]);
  if (direction === 'OUT' && qty > before.net) {
    throw apiError_('CONFLICT', 'Undoing this would make stock negative (only ' + before.net + ' left).');
  }

  var entry = {
    entry_id: newId_('R'), timestamp: nowIso_(), email: user.email, variant: variant,
    material_id: materialId, direction: direction, qty: qty, note: 'Undo of ' + entryId, reverses: entryId
  };
  appendRows_('ReplacementLedger', [entry]);

  return { entry: entry, stock: assign_({ material_id: materialId }, stockLine_(replacementTotals_(variant)[materialId])) };
}

/* ============================================================================
 * Production: on-hand snapshots (latest row per material wins)
 * ========================================================================== */

/** material_id → latest ProductionCount row for one variant (rows are append-only, so last = latest). */
function latestCounts_(variant) {
  var latest = {};
  table_('ProductionCount').forEach(function (r) {
    if (String(r.variant) === variant) latest[String(r.material_id)] = r;
  });
  return latest;
}

function getProductionStock_(p) {
  var variant = requireVariant_(p);
  var latest = latestCounts_(variant);
  var lastAt = '';

  var materials = materialsOf_(variant).map(function (m) {
    var c = latest[String(m.material_id)];
    if (c && String(c.timestamp) > lastAt) lastAt = String(c.timestamp);
    return assign_(materialOut_(m), {
      on_hand_qty: c ? toNum_(c.on_hand_qty) : null,
      counted_at: c ? String(c.timestamp) : ''
    });
  });

  return { variant: variant, materials: materials, last_submitted_at: lastAt };
}

/** counts: [{material_id, on_hand_qty}]. A material's first-ever count is flagged as opening stock. */
function submitProductionCount_(p, user) {
  var variant = requireVariant_(p);
  var counts = p.counts;
  if (!Array.isArray(counts) || !counts.length) throw bad_('counts must be a non-empty list.');
  if (counts.length > MAX_COUNTS_PER_SUBMIT) throw bad_('Too many counts in one submit.');

  var latest = latestCounts_(variant);
  var seen = {};
  var ts = nowIso_();

  var rows = counts.map(function (c, i) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw bad_('counts[' + i + '] must be an object.');
    var materialId = str_(c, 'material_id', { required: true, max: 100 });
    if (seen[materialId]) throw bad_('Material ' + materialId + ' appears twice.');
    seen[materialId] = true;
    requireMaterial_(materialId, variant);
    return {
      entry_id: newId_('C'), timestamp: ts, email: user.email, variant: variant,
      material_id: materialId, on_hand_qty: num_(c, 'on_hand_qty'), is_opening: !latest[materialId]
    };
  });

  appendRows_('ProductionCount', rows);
  return getProductionStock_({ variant: variant });
}

/* ============================================================================
 * Targets and the shortage calculation
 * ========================================================================== */

function activeTarget_(variant) {
  var t = null;
  table_('Targets').forEach(function (r) {
    if (String(r.variant) === variant && isTrue_(r.active)) t = r;
  });
  return t;
}

function listTargets_() {
  return activeProducts_().map(function (x) {
    var t = activeTarget_(String(x.variant));
    return { variant: String(x.variant), category: String(x.category),
             target_units: t ? toNum_(t.target_units) : null, target_id: t ? String(t.target_id) : '' };
  });
}

/** Replaces the variant's active target (old rows are kept, marked inactive). */
function setTarget_(p) {
  var variant = requireVariant_(p);
  var units = num_(p, 'units', { integer: true });

  table_('Targets')
    .filter(function (r) { return String(r.variant) === variant && isTrue_(r.active); })
    .forEach(function (r) { updateCells_('Targets', r._row, { active: false }); });

  var row = { target_id: newId_('T'), variant: variant, target_units: units, active: true };
  appendRows_('Targets', [row]);
  return row;
}

/**
 * material_id → quantity already in the purchase pipeline and not yet in production stock:
 * the unreceived part of every open order, plus goods received but not yet handed over.
 */
function onOrderByMaterial_() {
  var byOrder = receiptsByOrder_();
  var pending = {};
  table_('Orders').forEach(function (o) {
    var pr = orderProgress_(o, byOrder[String(o.order_id)]);
    var open = o.status === S.HANDED ? 0 : pr.outstanding_qty;
    var id = String(o.material_id);
    pending[id] = (pending[id] || 0) + open + (pr.received_qty - pr.handed_qty);
  });
  return pending;
}

/**
 * required  = target_units × unit_per_product
 * available = Replacement net (ΣIN − ΣOUT) + Production latest on-hand
 * order_qty = max(0, required − available − on_order)
 *
 * on_order (already ordered but not yet handed to production) is subtracted so that pressing
 * "Send to purchase" twice does not order the same shortage twice.
 */
function computeShortage_(p) {
  var variant = requireVariant_(p);
  var t = activeTarget_(variant);
  var target = t ? toNum_(t.target_units) : 0;

  var repl = replacementTotals_(variant);
  var prod = latestCounts_(variant);
  var onOrder = onOrderByMaterial_();

  var rows = materialsOf_(variant).map(function (m) {
    var id = String(m.material_id);
    var upp = toNum_(m.unit_per_product);
    var required = round_(target * upp);
    var replacement = stockLine_(repl[id]).net;
    var production = prod[id] ? toNum_(prod[id].on_hand_qty) : 0;
    var available = round_(replacement + production);
    var on_order = round_(onOrder[id] || 0);
    return {
      material_id: id, material_name: String(m.material_name), unit_per_product: upp,
      required: required, replacement: replacement, production: production, available: available,
      on_order: on_order, order_qty: round_(Math.max(0, required - available - on_order))
    };
  });

  return {
    variant: variant,
    target_units: t ? target : null,
    rows: rows,
    shortage_count: rows.filter(function (r) { return r.order_qty > 0; }).length
  };
}

/** Turns the current shortage into New orders. Safe to press twice: on_order absorbs the first batch. */
function generateOrders_(p, user) {
  var result = computeShortage_(p);
  if (result.target_units === null) throw apiError_('CONFLICT', 'Set a target for ' + result.variant + ' first.');

  var ts = nowIso_();
  var orders = result.rows
    .filter(function (r) { return r.order_qty > 0; })
    .map(function (r) {
      return {
        order_id: newId_('O'), created_at: ts, material_id: r.material_id, order_qty: r.order_qty,
        status: S.NEW, supplier: '', pi_no: '', pi_url: '', dispatch_date: '', expected_shipment: '',
        note: 'Target ' + result.target_units + ' × ' + result.variant, updated_by: user.email, updated_at: ts
      };
    });

  appendRows_('Orders', orders);

  var idx = materialIndex_();
  return { variant: result.variant, created: orders.map(function (o) { return orderOut_(o, [], idx); }) };
}

/* ============================================================================
 * Purchase pipeline, receiving and hand-over
 * ========================================================================== */

function receiptsByOrder_() {
  var map = {};
  table_('OrderReceipts').forEach(function (r) {
    var id = String(r.order_id);
    (map[id] = map[id] || []).push(r);
  });
  return map;
}

function orderProgress_(order, receipts) {
  var received = 0;
  var handed = 0;
  (receipts || []).forEach(function (r) {
    var q = toNum_(r.received_qty);
    received += q;
    if (r.handed_over_at) handed += q;
  });
  return {
    received_qty: round_(received),
    handed_qty: round_(handed),
    outstanding_qty: round_(Math.max(0, toNum_(order.order_qty) - received))
  };
}

function orderOut_(o, receipts, idx) {
  var out = {};
  SCHEMA.Orders.forEach(function (h) { out[h] = o[h] === undefined || o[h] === null ? '' : o[h]; });
  out.order_qty = toNum_(o.order_qty);
  var m = idx[String(o.material_id)];
  out.material_name = m ? String(m.material_name) : '';
  out.variant = m ? String(m.variant) : '';
  return assign_(out, orderProgress_(o, receipts));
}

function findOrder_(orderId) {
  var o = table_('Orders').filter(function (x) { return String(x.order_id) === orderId; })[0];
  if (!o) throw apiError_('NOT_FOUND', 'Order "' + orderId + '" not found.');
  return o;
}

function freshOrder_(orderId) {
  var o = findOrder_(orderId);
  return orderOut_(o, receiptsByOrder_()[orderId], materialIndex_());
}

/** Newest first. Optional filters: status, variant. */
function listOrders_(p) {
  var status = str_(p, 'status', { max: 40 });
  var variant = str_(p, 'variant', { max: 100 });
  var byOrder = receiptsByOrder_();
  var idx = materialIndex_();

  var orders = table_('Orders')
    .map(function (o) { return orderOut_(o, byOrder[String(o.order_id)], idx); })
    .filter(function (o) { return (!status || o.status === status) && (!variant || o.variant === variant); })
    .reverse();

  return { statuses: ORDER_STATUSES, manual_statuses: MANUAL_STATUSES, orders: orders };
}

var EDITABLE_ORDER_FIELDS = {
  status: 'status', supplier: 100, pi_no: 60, pi_url: 500, note: 300,
  dispatch_date: 'date', expected_shipment: 'date'
};

/** fields: any of status, supplier, pi_no, pi_url, dispatch_date, expected_shipment, note. */
function updateOrderStatus_(p, user) {
  var orderId = str_(p, 'order_id', { required: true, max: 100 });
  var order = findOrder_(orderId);
  var fields = p.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw bad_('fields must be an object.');

  var updates = {};
  Object.keys(fields).forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(EDITABLE_ORDER_FIELDS, k)) throw bad_('Field "' + k + '" cannot be edited.');
    var kind = EDITABLE_ORDER_FIELDS[k];
    if (kind === 'date') updates[k] = date_(fields, k);
    else if (kind === 'status') updates[k] = str_(fields, k, { required: true, max: 40 });
    else updates[k] = str_(fields, k, { max: kind });
  });
  if (!Object.keys(updates).length) throw bad_('Nothing to update.');

  if (order.status === S.HANDED && Object.keys(updates).some(function (k) { return k !== 'note'; })) {
    throw apiError_('CONFLICT', 'This order is closed (handed to production). Only its note can change.');
  }
  if (updates.pi_url && !/^https:\/\/\S+$/i.test(updates.pi_url)) {
    throw bad_('pi_url must be an https:// link, e.g. a Google Drive link.');
  }
  if (updates.status !== undefined && updates.status !== order.status) {
    if (ORDER_STATUSES.indexOf(updates.status) === -1) throw bad_('Unknown status "' + updates.status + '".');
    if (MANUAL_STATUSES.indexOf(updates.status) === -1) {
      throw bad_('"' + updates.status + '" is set automatically: use Receive goods or Hand over to production.');
    }
    if (order.status === S.RECEIVED) {
      throw apiError_('CONFLICT', 'Goods have already been received on this order, so its status cannot move back.');
    }
  }

  updates.updated_by = user.email;
  updates.updated_at = nowIso_();
  updateCells_('Orders', order._row, updates);
  return freshOrder_(orderId);
}

/** Records a (possibly partial) receipt. The order stays in "Goods received" until handed over. */
function receiveGoods_(p, user) {
  var orderId = str_(p, 'order_id', { required: true, max: 100 });
  var order = findOrder_(orderId);
  if (order.status === S.HANDED) throw apiError_('CONFLICT', 'This order is already closed.');

  var materialId = str_(p, 'material_id', { max: 100 }) || String(order.material_id);
  if (materialId !== String(order.material_id)) throw bad_('material_id does not match this order.');

  var qty = num_(p, 'qty', { positive: true });
  var progress = orderProgress_(order, receiptsByOrder_()[orderId]);
  if (qty > progress.outstanding_qty) {
    throw apiError_('CONFLICT', 'Only ' + progress.outstanding_qty + ' is still outstanding on this order.');
  }

  var ts = nowIso_();
  appendRows_('OrderReceipts', [{
    receipt_id: newId_('G'), order_id: orderId, material_id: materialId, received_qty: qty,
    received_at: ts, received_by: user.email, handed_over_at: ''
  }]);
  updateCells_('Orders', order._row, { status: S.RECEIVED, updated_by: user.email, updated_at: ts });

  return freshOrder_(orderId);
}

/**
 * Moves every received-but-not-handed-over quantity for a variant into Production stock
 * (a new on-hand snapshot = latest + received), stamps those receipts, and closes orders
 * that are fully received and fully handed over.
 */
function handoverToProduction_(p, user) {
  var variant = requireVariant_(p);
  var idx = materialIndex_();

  var pending = table_('OrderReceipts').filter(function (r) {
    var m = idx[String(r.material_id)];
    return !r.handed_over_at && m && String(m.variant) === variant;
  });
  if (!pending.length) return { variant: variant, handed: [], closed_orders: [] };

  var sums = {};
  pending.forEach(function (r) {
    var id = String(r.material_id);
    sums[id] = round_((sums[id] || 0) + toNum_(r.received_qty));
  });

  var latest = latestCounts_(variant);
  var ts = nowIso_();
  var countRows = Object.keys(sums).map(function (id) {
    var before = latest[id] ? toNum_(latest[id].on_hand_qty) : 0;
    return {
      entry_id: newId_('C'), timestamp: ts, email: user.email, variant: variant,
      material_id: id, on_hand_qty: round_(before + sums[id]), is_opening: false
    };
  });
  appendRows_('ProductionCount', countRows);

  pending.forEach(function (r) { updateCells_('OrderReceipts', r._row, { handed_over_at: ts }); });

  var byOrder = receiptsByOrder_();
  var closed = [];
  table_('Orders').forEach(function (o) {
    if (o.status !== S.RECEIVED) return;
    var pr = orderProgress_(o, byOrder[String(o.order_id)]);
    if (pr.outstanding_qty === 0 && pr.handed_qty >= pr.received_qty) {
      updateCells_('Orders', o._row, { status: S.HANDED, updated_by: user.email, updated_at: ts });
      closed.push(String(o.order_id));
    }
  });

  return {
    variant: variant,
    handed: Object.keys(sums).map(function (id) {
      return { material_id: id, material_name: idx[id] ? String(idx[id].material_name) : '', qty: sums[id] };
    }),
    closed_orders: closed
  };
}

/**
 * Stock of every active variant in one call, for Admin's stock report and hand-over list.
 * Per material: replacement (net), production (latest on-hand), available (sum),
 * on_order (ordered, not yet received) and awaiting_handover (received, not yet handed over).
 */
function getStockReport_() {
  var awaiting = {};
  table_('OrderReceipts').forEach(function (r) {
    if (r.handed_over_at) return;
    var id = String(r.material_id);
    awaiting[id] = (awaiting[id] || 0) + toNum_(r.received_qty);
  });
  var pipeline = onOrderByMaterial_(); // outstanding + received-not-handed

  return {
    variants: activeProducts_().map(function (pr) {
      var variant = String(pr.variant);
      var repl = replacementTotals_(variant);
      var prod = latestCounts_(variant);
      return {
        variant: variant,
        category: String(pr.category),
        materials: materialsOf_(variant).map(function (m) {
          var id = String(m.material_id);
          var replacement = stockLine_(repl[id]).net;
          var production = prod[id] ? toNum_(prod[id].on_hand_qty) : 0;
          var waiting = round_(awaiting[id] || 0);
          return assign_(materialOut_(m), {
            replacement: replacement,
            production: production,
            available: round_(replacement + production),
            on_order: round_(Math.max(0, (pipeline[id] || 0) - waiting)),
            awaiting_handover: waiting
          });
        })
      };
    })
  };
}

/* ============================================================================
 * Admin: users, products, materials
 * ========================================================================== */

function listUsers_() {
  return table_('Users').map(function (u) {
    return { email: lower_(u.email), name: String(u.name || ''), role: String(u.role), active: isTrue_(u.active) };
  });
}

/** Keyed by (email, role): one row per role an email holds. */
function upsertUser_(p, user) {
  var email = lower_(str_(p, 'email', { required: true, max: 254 }));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad_('email is not a valid address.');
  var role = str_(p, 'role', { required: true, max: 20 });
  if (ROLES.indexOf(role) === -1) throw bad_('role must be one of: ' + ROLES.join(', ') + '.');
  var name = str_(p, 'name', { max: 100 });
  var active = bool_(p, 'active', true);

  if (email === user.email && role === 'Admin' && !active) {
    throw apiError_('CONFLICT', 'You cannot remove your own Admin access.');
  }

  var existing = table_('Users').filter(function (u) { return lower_(u.email) === email && u.role === role; })[0];
  if (existing) updateCells_('Users', existing._row, { name: name || String(existing.name || ''), active: active });
  else appendRows_('Users', [{ email: email, name: name, role: role, active: active }]);

  return listUsers_();
}

/** Omit product_id to create. A variant's name can't change later (stock history refers to it). */
function upsertProduct_(p) {
  var id = str_(p, 'product_id', { max: 50 });
  var category = str_(p, 'category', { required: true, max: 100 });
  var variant = str_(p, 'variant', { required: true, max: 100 });
  var active = bool_(p, 'active', true);
  var products = table_('Products');

  var clash = products.filter(function (x) {
    return String(x.variant).toLowerCase() === variant.toLowerCase() && String(x.product_id) !== id;
  })[0];
  if (clash) throw apiError_('CONFLICT', 'Variant "' + variant + '" already exists (' + clash.product_id + ').');

  if (id) {
    var ex = products.filter(function (x) { return String(x.product_id) === id; })[0];
    if (!ex) throw apiError_('NOT_FOUND', 'Product "' + id + '" not found.');
    if (String(ex.variant) !== variant) {
      throw apiError_('CONFLICT', 'A variant cannot be renamed. Deactivate it and create a new one.');
    }
    updateCells_('Products', ex._row, { category: category, active: active });
    return productOut_({ product_id: id, category: category, variant: variant, active: active });
  }

  var row = { product_id: newId_('P'), category: category, variant: variant, active: active };
  appendRows_('Products', [row]);
  return productOut_(row);
}

/** Omit material_id to create. A material can't move to another variant later. */
function upsertMaterial_(p) {
  var id = str_(p, 'material_id', { max: 50 });
  var variant = str_(p, 'variant', { required: true, max: 100 });
  if (!table_('Products').some(function (x) { return String(x.variant) === variant; })) {
    throw apiError_('NOT_FOUND', 'Unknown variant "' + variant + '".');
  }
  var name = str_(p, 'material_name', { required: true, max: 100 });
  var upp = num_(p, 'unit_per_product', { positive: true });
  var active = bool_(p, 'active', true);
  var materials = table_('Materials');

  var dup = active && materials.filter(function (m) {
    return String(m.variant) === variant && isTrue_(m.active) && String(m.material_id) !== id &&
           String(m.material_name).toLowerCase() === name.toLowerCase();
  })[0];
  if (dup) throw apiError_('CONFLICT', '"' + name + '" already exists for ' + variant + ' (' + dup.material_id + ').');

  if (id) {
    var ex = materials.filter(function (m) { return String(m.material_id) === id; })[0];
    if (!ex) throw apiError_('NOT_FOUND', 'Material "' + id + '" not found.');
    if (String(ex.variant) !== variant) throw apiError_('CONFLICT', 'A material cannot move to another variant.');
    updateCells_('Materials', ex._row, { material_name: name, unit_per_product: upp, active: active });
    return materialOut_({ material_id: id, variant: variant, material_name: name, unit_per_product: upp, active: active });
  }

  var row = { material_id: newId_('M'), variant: variant, material_name: name, unit_per_product: upp, active: active };
  appendRows_('Materials', [row]);
  return materialOut_(row);
}

/* ============================================================================
 * Sheet access: tabs as arrays of objects
 * ========================================================================== */

/** Per-request memo of tab contents. Cleared for a tab whenever this request writes to it. */
var memo_ = {};

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw apiError_('CONFIG', 'Tab "' + name + '" is missing. Run setupSheets.');
  return sh;
}

/** Reads a tab as [{header: value, ..., _row: sheetRowNumber}], skipping blank rows. */
function table_(name) {
  if (memo_[name]) return memo_[name];

  var headers = SCHEMA[name];
  var sh = sheet_(name);
  if (sh.getMaxColumns() < headers.length) {
    throw apiError_('CONFIG', 'Tab "' + name + '" is missing columns. Re-run setupSheets.');
  }
  var values = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), headers.length).getValues();

  var found = values[0].map(function (h) { return String(h).trim(); });
  if (found.join('|') !== headers.join('|')) {
    throw apiError_('CONFIG', 'Headers in tab "' + name + '" do not match the schema. Re-run setupSheets.');
  }

  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (r.every(function (v) { return v === '' || v === null; })) continue;
    var obj = { _row: i + 1 };
    for (var j = 0; j < headers.length; j++) obj[headers[j]] = clean_(r[j]);
    rows.push(obj);
  }

  memo_[name] = rows;
  return rows;
}

/** Appends row objects (missing keys → blank). Text columns are forced to plain-text format. */
function appendRows_(name, objs) {
  if (!objs.length) return objs;
  var headers = SCHEMA[name];
  var sh = sheet_(name);
  var start = sh.getLastRow() + 1;
  var needed = start + objs.length - 1 - sh.getMaxRows();
  if (needed > 0) sh.insertRowsAfter(sh.getMaxRows(), needed + 100);

  headers.forEach(function (h, i) {
    if (TEXT_COLUMNS.indexOf(h) !== -1) sh.getRange(start, i + 1, objs.length, 1).setNumberFormat('@');
  });

  var values = objs.map(function (o) {
    return headers.map(function (h) { return o[h] === undefined || o[h] === null ? '' : o[h]; });
  });
  sh.getRange(start, 1, objs.length, headers.length).setValues(values);

  delete memo_[name];
  return objs;
}

/** Updates named cells of one row. Only for master data and status fields, never ledger history. */
function updateCells_(name, rowNum, fields) {
  var headers = SCHEMA[name];
  var sh = sheet_(name);
  Object.keys(fields).forEach(function (h) {
    var col = headers.indexOf(h);
    if (col === -1) throw new Error('Unknown column "' + h + '" in ' + name);
    var cell = sh.getRange(rowNum, col + 1);
    if (TEXT_COLUMNS.indexOf(h) !== -1) cell.setNumberFormat('@');
    cell.setValue(fields[h] === undefined || fields[h] === null ? '' : fields[h]);
  });
  delete memo_[name];
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) throw apiError_('BUSY', 'The server is busy. Please try again.');
  try {
    memo_ = {}; // read fresh data now that we hold the lock
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

/* ============================================================================
 * Small helpers: validation, formatting, errors
 * ========================================================================== */

function apiError_(code, message) {
  var err = new Error(message);
  err.apiCode = code;
  return err;
}

function bad_(message) { return apiError_('BAD_REQUEST', message); }

function toApiError_(err) {
  if (err && err.apiCode) return { code: err.apiCode, message: err.message };
  console.error(err && err.stack ? err.stack : String(err));
  return { code: 'INTERNAL', message: 'Unexpected server error. Details are in the Apps Script execution log.' };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function str_(p, field, opt) {
  opt = opt || {};
  var max = opt.max || 200;
  var v = p[field];
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string' && typeof v !== 'number') throw bad_(field + ' must be text.');
  v = String(v).trim();
  if (opt.required && !v) throw bad_(field + ' is required.');
  if (v.length > max) throw bad_(field + ' is too long (max ' + max + ' characters).');
  return v;
}

/** Non-negative number by default; opt.positive → > 0; opt.integer → whole number. */
function num_(p, field, opt) {
  opt = opt || {};
  var v = p[field];
  var n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !isFinite(n)) throw bad_(field + ' must be a number.');
  if (opt.positive && !(n > 0)) throw bad_(field + ' must be greater than 0.');
  if (n < 0) throw bad_(field + ' cannot be negative.');
  if (opt.integer && Math.floor(n) !== n) throw bad_(field + ' must be a whole number.');
  if (n > MAX_QTY) throw bad_(field + ' is too large.');
  return round_(n);
}

function bool_(p, field, dflt) {
  var v = p[field];
  if (v === undefined || v === null || v === '') return dflt;
  if (v === true || v === 'TRUE' || v === 'true') return true;
  if (v === false || v === 'FALSE' || v === 'false') return false;
  throw bad_(field + ' must be true or false.');
}

function date_(p, field) {
  var v = str_(p, field, { max: 10 });
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad_(field + ' must be a date like 2026-12-24.');
  return v;
}

function clean_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), "yyyy-MM-dd'T'HH:mm:ssXXX");
  if (typeof v === 'string') return v.trim();
  return v;
}

function assign_(target, src) {
  Object.keys(src).forEach(function (k) { target[k] = src[k]; });
  return target;
}

function tz_() { return Session.getScriptTimeZone() || 'Asia/Kolkata'; }
function nowIso_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }

function newId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), tz_(), 'yyMMddHHmmss') + '-' +
         Utilities.getUuid().slice(0, 4).toUpperCase();
}

function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function lower_(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function toNum_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function round_(n) { return Math.round(n * 1000) / 1000; }

function sha256_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text));
}

/* ============================================================================
 * Editor-only self-test (not reachable from the web: doPost never calls it)
 * ========================================================================== */

/**
 * Run from the editor after setup. Checks config, that a fake token is refused, that you
 * are an active user, and (if the sample data is loaded) the Build Plan's 401R example.
 */
function selfTest() {
  var lines = [];

  var cfg = clientIdConfig_();
  lines.push(cfg.id ? '✔ Client ID is set (from ' + cfg.source + ')' : '✘ Client ID is missing');

  var fake = JSON.stringify({ action: 'whoami', token: 'fake.token.for-the-deny-test-0000000000' });
  var res = JSON.parse(doPost({ postData: { contents: fake } }).getContent());
  lines.push(res.ok === false && res.error.code === 'UNAUTHENTICATED'
    ? '✔ a fake sign-in token is refused'
    : '✘ fake token was NOT refused: ' + JSON.stringify(res));

  var noToken = JSON.parse(doPost({ postData: { contents: JSON.stringify({ action: 'listOrders' }) } }).getContent());
  lines.push(noToken.ok === false && noToken.error.code === 'UNAUTHENTICATED'
    ? '✔ a request without a token is refused'
    : '✘ request without token was NOT refused: ' + JSON.stringify(noToken));

  var me = getUser_(lower_(Session.getActiveUser().getEmail()));
  lines.push(me.roles.length
    ? '✔ ' + me.email + ' is an active user: ' + me.roles.join(', ')
    : '✘ ' + me.email + ' is not an active user in the Users tab');

  var hasSample = table_('Products').some(function (x) { return String(x.variant) === '401R' && isTrue_(x.active); });
  if (hasSample) {
    var s = computeShortage_({ variant: '401R' });
    var got = {};
    s.rows.forEach(function (r) { got[r.material_name] = r.order_qty; });
    var want = { 'PCB with Sensor': 50, 'PCB without Sensor': 0, 'Body': 120, 'Body-Cap': 0, 'Tip': 150 };
    var pass = Object.keys(want).every(function (k) { return got[k] === want[k]; });
    lines.push(pass
      ? '✔ 401R shortage matches the Build Plan: 50 / 0 / 120 / 0 / 150'
      : '✘ 401R shortage is ' + JSON.stringify(got) + '. Expected ' + JSON.stringify(want) +
        ' (orders or entries added since seeding change this).');
  } else {
    lines.push('– shortage check skipped (run seedSampleData to enable it)');
  }

  notify_('Backend self-test', lines);
}
