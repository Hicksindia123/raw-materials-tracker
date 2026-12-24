/**
 * Raw Materials Tracking System — sheet setup (Phase 0) and shared schema.
 *
 * HOW TO USE
 *   1. Open your Google Sheet → Extensions → Apps Script.
 *   2. Create a file named "Setup" and paste this whole file in. Save.
 *   3. In the function dropdown pick `setupSheets` → Run. Approve the permission prompt.
 *   4. (Optional, for testing) Run `seedSampleData` to load the 401R worked example.
 *
 * Safe to re-run: it creates missing tabs, fills an empty header row and appends new
 * trailing columns when the schema grows, but never deletes or overwrites data rows.
 *
 * Code.gs (the backend) reads SCHEMA, ROLES, DIRECTIONS, ORDER_STATUSES and TEXT_COLUMNS
 * from this file, so keep both files in the same Apps Script project.
 */

/** The data model. Order = order of tabs in the Sheet. New columns go at the END only. */
var SCHEMA = {
  Users:             ['email', 'name', 'role', 'active'],
  Products:          ['product_id', 'category', 'variant', 'active'],
  Materials:         ['material_id', 'variant', 'material_name', 'unit_per_product', 'active'],
  ReplacementLedger: ['entry_id', 'timestamp', 'email', 'variant', 'material_id', 'direction', 'qty', 'note',
                      'reverses'],
  ProductionCount:   ['entry_id', 'timestamp', 'email', 'variant', 'material_id', 'on_hand_qty', 'is_opening'],
  Targets:           ['target_id', 'variant', 'target_units', 'active'],
  Orders:            ['order_id', 'created_at', 'material_id', 'order_qty', 'status', 'supplier',
                      'pi_no', 'pi_url', 'dispatch_date', 'expected_shipment', 'note', 'updated_by',
                      'updated_at'],
  OrderReceipts:     ['receipt_id', 'order_id', 'material_id', 'received_qty', 'received_at', 'received_by',
                      'handed_over_at']
};

var ROLES = ['Admin', 'Replacement', 'Production', 'Purchase'];
var DIRECTIONS = ['IN', 'OUT'];
var ORDER_STATUSES = ['New', 'Order placed', 'Unable to get parts', 'PI received',
                      'Dispatched', 'Expected shipment', 'Goods received', 'Handed to production'];

/**
 * Columns stored as plain text. Without this, Sheets silently turns "2026-12-24" into a
 * Date object and IDs like "001" into the number 1, which breaks lookups later.
 */
var TEXT_COLUMNS = ['email', 'product_id', 'material_id', 'variant', 'entry_id', 'target_id',
                    'order_id', 'receipt_id', 'timestamp', 'created_at', 'received_at',
                    'dispatch_date', 'expected_shipment', 'pi_no', 'reverses', 'updated_at',
                    'handed_over_at'];

var BOOLEAN_COLUMNS = ['active', 'is_opening'];

function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var report = [];

  Object.keys(SCHEMA).forEach(function (tabName, index) {
    var headers = SCHEMA[tabName];
    var sheet = ss.getSheetByName(tabName);
    var created = false;

    if (!sheet) {
      sheet = ss.insertSheet(tabName, index);
      created = true;
    }

    if (sheet.getMaxColumns() < headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    }

    var existing = sheet.getRange(1, 1, 1, sheet.getMaxColumns()).getValues()[0]
      .map(function (v) { return String(v).trim(); });
    while (existing.length && existing[existing.length - 1] === '') existing.pop();

    var isPrefix = existing.length <= headers.length &&
      existing.every(function (h, i) { return h === headers[i]; });

    if (!isPrefix) {
      report.push('⚠ ' + tabName + ': row 1 has different headers, so it was left untouched. ' +
                  'Expected: ' + headers.join(', '));
      return;
    }

    var added = headers.length - existing.length;
    if (added > 0) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

    formatSheet_(sheet, headers);

    if (created) report.push('✔ created ' + tabName);
    else if (added > 0 && existing.length > 0) report.push('✔ upgraded ' + tabName + ' (+' + added + ' column)');
    else report.push('✔ checked ' + tabName);
  });

  removeDefaultSheet_(ss);
  var adminNote = seedFirstAdmin_(ss);
  if (adminNote) report.push(adminNote);

  notify_('Setup complete', report);
}

function formatSheet_(sheet, headers) {
  var maxRows = sheet.getMaxRows();

  // Header styling + freeze.
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold')
    .setBackground('#e8eef7');
  sheet.setFrozenRows(1);

  // Trim unused columns so the tab is exactly the table.
  var extra = sheet.getMaxColumns() - headers.length;
  if (extra > 0) sheet.deleteColumns(headers.length + 1, extra);

  headers.forEach(function (header, i) {
    var col = i + 1;
    var body = sheet.getRange(2, col, Math.max(maxRows - 1, 1), 1);

    if (TEXT_COLUMNS.indexOf(header) !== -1) body.setNumberFormat('@');

    if (BOOLEAN_COLUMNS.indexOf(header) !== -1) {
      body.setDataValidation(listRule_(['TRUE', 'FALSE']));
    }
    if (header === 'role')      body.setDataValidation(listRule_(ROLES));
    if (header === 'direction') body.setDataValidation(listRule_(DIRECTIONS));
    if (header === 'status')    body.setDataValidation(listRule_(ORDER_STATUSES));
  });

  sheet.autoResizeColumns(1, headers.length);
}

function listRule_(values) {
  return SpreadsheetApp.newDataValidation()
    .requireValueInList(values, true)
    .setAllowInvalid(false)
    .build();
}

/** Deletes the blank "Sheet1" a new spreadsheet starts with, if it is still empty. */
function removeDefaultSheet_(ss) {
  ['Sheet1', 'Sheet 1'].forEach(function (name) {
    var s = ss.getSheetByName(name);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
}

/**
 * If Users is empty, adds whoever ran this script as the first Admin, so you are never
 * locked out of your own app. Add the rest of your team by hand afterwards.
 */
function seedFirstAdmin_(ss) {
  var users = ss.getSheetByName('Users');
  if (users.getLastRow() > 1) return null;

  var email = Session.getActiveUser().getEmail();
  if (!email) return '⚠ Could not read your email. Add yourself to Users as Admin by hand.';

  users.appendRow([email.toLowerCase(), 'Owner', 'Admin', true]);
  return '✔ added ' + email + ' to Users as Admin';
}

/**
 * OPTIONAL: loads the worked example from the Build Plan (Digital Thermometer → 401R,
 * five material heads, target 400) so the backend has something to calculate against.
 * Only adds rows to tabs that are still empty. Delete the rows before going live.
 */
function seedSampleData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ssXXX");
  var me = Session.getActiveUser().getEmail().toLowerCase();

  appendIfEmpty_(ss, 'Products', [
    ['P-401R', 'Digital Thermometer', '401R', true]
  ]);

  appendIfEmpty_(ss, 'Materials', [
    ['M-401R-PCBS', '401R', 'PCB with Sensor',    1, true],
    ['M-401R-PCB',  '401R', 'PCB without Sensor', 1, true],
    ['M-401R-BODY', '401R', 'Body',               1, true],
    ['M-401R-CAP',  '401R', 'Body-Cap',           1, true],
    ['M-401R-TIP',  '401R', 'Tip',                2, true]
  ]);

  appendIfEmpty_(ss, 'Targets', [
    ['T-401R', '401R', 400, true]
  ]);

  // Replacement stock (all INs, from 0): 150 / 220 / 100 / 300 / 300
  appendIfEmpty_(ss, 'ReplacementLedger', [
    ['R-0001', now, me, '401R', 'M-401R-PCBS', 'IN', 150, 'sample opening', ''],
    ['R-0002', now, me, '401R', 'M-401R-PCB',  'IN', 220, 'sample opening', ''],
    ['R-0003', now, me, '401R', 'M-401R-BODY', 'IN', 100, 'sample opening', ''],
    ['R-0004', now, me, '401R', 'M-401R-CAP',  'IN', 300, 'sample opening', ''],
    ['R-0005', now, me, '401R', 'M-401R-TIP',  'IN', 300, 'sample opening', '']
  ]);

  // Production on-hand: 200 / 210 / 180 / 160 / 350
  appendIfEmpty_(ss, 'ProductionCount', [
    ['C-0001', now, me, '401R', 'M-401R-PCBS', 200, true],
    ['C-0002', now, me, '401R', 'M-401R-PCB',  210, true],
    ['C-0003', now, me, '401R', 'M-401R-BODY', 180, true],
    ['C-0004', now, me, '401R', 'M-401R-CAP',  160, true],
    ['C-0005', now, me, '401R', 'M-401R-TIP',  350, true]
  ]);

  // Expected shortage (run selfTest): PCB with Sensor 50, Body 120, Tip 150.
  notify_('Sample data', ['Sample 401R data loaded (only into tabs that were empty).']);
}

function appendIfEmpty_(ss, tabName, rows) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Run setupSheets first: tab "' + tabName + '" is missing.');
  if (sheet.getLastRow() > 1) return;
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/** Logs the lines and, when the Sheet is open, also shows them in a pop-up. */
function notify_(title, lines) {
  Logger.log(title + '\n' + lines.join('\n'));
  try {
    SpreadsheetApp.getUi().alert(title + '\n\n' + lines.join('\n'));
  } catch (e) {
    // No UI available (e.g. the Sheet tab isn't open). The execution log has the result.
  }
}
