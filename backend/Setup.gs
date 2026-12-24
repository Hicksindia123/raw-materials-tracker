/**
 * Raw Materials Tracking System — Phase 0 sheet setup.
 *
 * HOW TO USE
 *   1. Open your Google Sheet → Extensions → Apps Script.
 *   2. Create a file named "Setup" and paste this whole file in. Save.
 *   3. In the function dropdown pick `setupSheets` → Run. Approve the permission prompt.
 *   4. (Optional, for testing) Run `seedSampleData` to load the 401R worked example.
 *
 * Safe to re-run: it creates missing tabs and fills an empty header row, but never
 * deletes or overwrites rows that already hold data.
 */

/** The data model from the Build Plan, Section 3. Order = order of tabs in the Sheet. */
var SCHEMA = {
  Users:             ['email', 'name', 'role', 'active'],
  Products:          ['product_id', 'category', 'variant', 'active'],
  Materials:         ['material_id', 'variant', 'material_name', 'unit_per_product', 'active'],
  ReplacementLedger: ['entry_id', 'timestamp', 'email', 'variant', 'material_id', 'direction', 'qty', 'note'],
  ProductionCount:   ['entry_id', 'timestamp', 'email', 'variant', 'material_id', 'on_hand_qty', 'is_opening'],
  Targets:           ['target_id', 'variant', 'target_units', 'active'],
  Orders:            ['order_id', 'created_at', 'material_id', 'order_qty', 'status', 'supplier',
                      'pi_no', 'pi_url', 'dispatch_date', 'expected_shipment', 'note', 'updated_by'],
  OrderReceipts:     ['receipt_id', 'order_id', 'material_id', 'received_qty', 'received_at', 'received_by']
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
                    'dispatch_date', 'expected_shipment', 'pi_no'];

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

    var firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    var rowIsEmpty = firstRow.every(function (v) { return v === '' || v === null; });

    if (rowIsEmpty) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else if (firstRow.join('|') !== headers.join('|')) {
      report.push('⚠ ' + tabName + ': row 1 already has different headers — left untouched. ' +
                  'Expected: ' + headers.join(', '));
      return;
    }

    formatSheet_(sheet, headers);
    report.push((created ? '✔ created ' : '✔ checked ') + tabName);
  });

  removeDefaultSheet_(ss);
  var adminNote = seedFirstAdmin_(ss);
  if (adminNote) report.push(adminNote);

  Logger.log(report.join('\n'));
  SpreadsheetApp.getUi().alert('Setup complete\n\n' + report.join('\n'));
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
  if (!email) return '⚠ Could not read your email — add yourself to Users as Admin by hand.';

  users.appendRow([email.toLowerCase(), 'Owner', 'Admin', 'TRUE']);
  return '✔ added ' + email + ' to Users as Admin';
}

/**
 * OPTIONAL: loads the worked example from the Build Plan (Digital Thermometer → 401R,
 * five material heads, target 400) so Phase 1 has something to calculate against.
 * Only adds rows to tabs that are still empty. Delete the rows before going live.
 */
function seedSampleData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = new Date().toISOString();
  var me = Session.getActiveUser().getEmail().toLowerCase();

  appendIfEmpty_(ss, 'Products', [
    ['P-401R', 'Digital Thermometer', '401R', 'TRUE']
  ]);

  appendIfEmpty_(ss, 'Materials', [
    ['M-401R-PCBS', '401R', 'PCB with Sensor',    1, 'TRUE'],
    ['M-401R-PCB',  '401R', 'PCB without Sensor', 1, 'TRUE'],
    ['M-401R-BODY', '401R', 'Body',               1, 'TRUE'],
    ['M-401R-CAP',  '401R', 'Body-Cap',           1, 'TRUE'],
    ['M-401R-TIP',  '401R', 'Tip',                2, 'TRUE']
  ]);

  appendIfEmpty_(ss, 'Targets', [
    ['T-401R', '401R', 400, 'TRUE']
  ]);

  // Replacement stock (all INs, from 0): 150 / 220 / 100 / 300 / 300
  appendIfEmpty_(ss, 'ReplacementLedger', [
    ['R-0001', now, me, '401R', 'M-401R-PCBS', 'IN', 150, 'sample opening'],
    ['R-0002', now, me, '401R', 'M-401R-PCB',  'IN', 220, 'sample opening'],
    ['R-0003', now, me, '401R', 'M-401R-BODY', 'IN', 100, 'sample opening'],
    ['R-0004', now, me, '401R', 'M-401R-CAP',  'IN', 300, 'sample opening'],
    ['R-0005', now, me, '401R', 'M-401R-TIP',  'IN', 300, 'sample opening']
  ]);

  // Production on-hand: 200 / 210 / 180 / 160 / 350
  appendIfEmpty_(ss, 'ProductionCount', [
    ['C-0001', now, me, '401R', 'M-401R-PCBS', 200, 'TRUE'],
    ['C-0002', now, me, '401R', 'M-401R-PCB',  210, 'TRUE'],
    ['C-0003', now, me, '401R', 'M-401R-BODY', 180, 'TRUE'],
    ['C-0004', now, me, '401R', 'M-401R-CAP',  160, 'TRUE'],
    ['C-0005', now, me, '401R', 'M-401R-TIP',  350, 'TRUE']
  ]);

  // Expected shortage once Phase 1 exists: PCB with Sensor 50, Body 120, Tip 150.
  SpreadsheetApp.getUi().alert('Sample 401R data loaded (only into tabs that were empty).');
}

function appendIfEmpty_(ss, tabName, rows) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Run setupSheets first — tab "' + tabName + '" is missing.');
  if (sheet.getLastRow() > 1) return;
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
