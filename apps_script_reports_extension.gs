/**
 * ============================================================================
 *  MCO1 Reports extension — paste into the EXISTING PDA Apps Script project
 *  (the one bound to the Sheet "PDA 领用与回收记录 (PDA Checkout & Return)").
 * ============================================================================
 *
 *  1) Create a new script file (e.g. "reports.gs") and paste this whole file.
 *
 *  2) In your EXISTING doGet(e) / doPost(e) add ONE block at the very top
 *     (before any PDA logic). Nothing else in the PDA handlers changes:
 *
 *       function doGet(e) {
 *         var r = reportsRouteGet_(e); if (r) return r;          // <-- add
 *         ... existing PDA doGet code ...
 *       }
 *
 *       function doPost(e) {
 *         var r = reportsRoutePost_(e); if (r) return r;         // <-- add
 *         ... existing PDA doPost code ...
 *       }
 *
 *     reportsRouteGet_/Post_ return null unless action is one of
 *     get_reports / save_overrides / save_report, so PDA requests are untouched.
 *
 *  3) Deploy > Manage deployments > edit > New version (Web app,
 *     "Execute as: Me", "Who has access: Anyone"). Paste the /exec URL in the
 *     dashboard: click the sync pill > Apps Script Web App URL.
 *
 *  Sheet "Reports" is created automatically in the same spreadsheet:
 *     key | json | updatedAt | updatedBy        rows: "data", "overrides"
 *
 *  Frontend contract
 *    GET  ?action=get_reports
 *         -> {ok:true, data:<object|null>, dataAt:<ms>, shared:{fields,log,rev}}
 *    POST ?action=save_overrides   (Content-Type text/plain, JSON body)
 *         body {fields:{k:{v|del,by,at}}, log:[{id,at,...}], rev, by}
 *         -> {ok:true, shared:{...merged...}}
 *    POST ?action=save_report
 *         body {data:{...}, updatedAt:<ms>, by}
 *         -> {ok:true, dataAt:<ms>, stored:<bool>}
 *    Errors -> {ok:false, error:"..."}
 * ============================================================================
 */

/* ---- Standalone wrappers: ONLY if this project has no doGet/doPost yet ----
 *
 * function doGet(e)  { return reportsRouteGet_(e)  || reportsJson_({ok:false, error:'unknown action'}); }
 * function doPost(e) { return reportsRoutePost_(e) || reportsJson_({ok:false, error:'unknown action'}); }
 */

var REPORTS_SHEET_NAME_ = 'Reports';
var REPORTS_ACTIONS_ = { get_reports: 1, save_overrides: 1, save_report: 1 };
var REPORTS_LOG_MAX_ = 200;

/** Router for doGet. Returns a ContentService output, or null if not ours. */
function reportsRouteGet_(e) {
  var action = e && e.parameter && e.parameter.action;
  if (action !== 'get_reports') return null;
  return reportsHandleGet_(e);
}

/** Router for doPost. Returns a ContentService output, or null if not ours. */
function reportsRoutePost_(e) {
  var action = e && e.parameter && e.parameter.action;
  var body = reportsParseBody_(e);
  if (!action && body && body.action) action = body.action;
  if (!REPORTS_ACTIONS_[action]) return null;
  if (action === 'get_reports') return reportsHandleGet_(e);
  return reportsHandlePost_(e, body || {}, action);
}

/** GET action=get_reports */
function reportsHandleGet_(e) {
  try {
    var sh = reportsSheet_();
    var d = reportsReadRow_(sh, 'data');
    var o = reportsNormShared_(reportsParse_(reportsReadRow_(sh, 'overrides').json));
    return reportsJson_({
      ok: true,
      data: reportsParse_(d.json),
      dataAt: d.updatedAt || 0,
      shared: o
    });
  } catch (err) {
    return reportsJson_({ ok: false, error: String(err && err.message || err) });
  }
}

/** POST action=save_overrides | save_report. body = parsed JSON. */
function reportsHandlePost_(e, body, action) {
  action = action || (e && e.parameter && e.parameter.action) || (body && body.action);
  var lock = LockService.getScriptLock();
  try {
    if (!body || typeof body !== 'object') return reportsJson_({ ok: false, error: 'invalid JSON body' });
    lock.waitLock(20000);
    var sh = reportsSheet_();
    var by = String(body.by || '').slice(0, 60);

    if (action === 'save_overrides') {
      var cur = reportsNormShared_(reportsParse_(reportsReadRow_(sh, 'overrides').json));
      var merged = reportsMergeShared_(cur, {
        fields: body.fields || (body.shared && body.shared.fields) || {},
        log: body.log || (body.shared && body.shared.log) || [],
        rev: body.rev || (body.shared && body.shared.rev) || 0
      });
      reportsWriteRow_(sh, 'overrides', JSON.stringify(merged), Date.now(), by);
      return reportsJson_({ ok: true, shared: merged });
    }

    if (action === 'save_report') {
      var data = body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) return reportsJson_({ ok: false, error: 'data must be an object' });
      var at = Number(body.updatedAt) || Date.now();
      var old = reportsReadRow_(sh, 'data');
      if (old.updatedAt && at < old.updatedAt) {               // latest-wins
        return reportsJson_({ ok: true, stored: false, dataAt: old.updatedAt });
      }
      reportsWriteRow_(sh, 'data', JSON.stringify(data), at, by);
      return reportsJson_({ ok: true, stored: true, dataAt: at });
    }

    return reportsJson_({ ok: false, error: 'unknown action: ' + action });
  } catch (err) {
    return reportsJson_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* ---------------------------- helpers ---------------------------- */

function reportsJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function reportsParseBody_(e) {
  try {
    var c = e && e.postData && e.postData.contents;
    return c ? JSON.parse(c) : null;
  } catch (err) { return null; }
}

function reportsParse_(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch (err) { return null; }
}

/** Get (or create) the 'Reports' sheet in the active spreadsheet. */
function reportsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(REPORTS_SHEET_NAME_);
  if (!sh) {
    sh = ss.insertSheet(REPORTS_SHEET_NAME_);
    sh.getRange(1, 1, 1, 4).setValues([['key', 'json', 'updatedAt', 'updatedBy']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function reportsFindRow_(sh, key) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var keys = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === key) return i + 2;
  return 0;
}

function reportsReadRow_(sh, key) {
  var r = reportsFindRow_(sh, key);
  if (!r) return { json: '', updatedAt: 0, updatedBy: '' };
  var v = sh.getRange(r, 1, 1, 4).getValues()[0];
  return { json: String(v[1] || ''), updatedAt: Number(v[2]) || 0, updatedBy: String(v[3] || '') };
}

function reportsWriteRow_(sh, key, json, at, by) {
  // Sheets cells hold max 50,000 chars; fail loudly rather than truncate.
  if (json.length > 49000) throw new Error('payload too large for one cell (' + json.length + ')');
  var r = reportsFindRow_(sh, key) || (Math.max(sh.getLastRow(), 1) + 1);
  sh.getRange(r, 1, 1, 4).setValues([[key, json, at, by || '']]);
  SpreadsheetApp.flush();
}

function reportsNormShared_(s) {
  if (!s || typeof s !== 'object') s = {};
  if (!s.fields || typeof s.fields !== 'object' || Array.isArray(s.fields)) s.fields = {};
  if (!Array.isArray(s.log)) s.log = [];
  s.rev = Number(s.rev) || 0;
  return s;
}

/** Field-level latest-wins merge (per-field 'at'); log merged by id. */
function reportsMergeShared_(a, b) {
  var o = reportsNormShared_(a);
  b = reportsNormShared_(b);
  Object.keys(b.fields).forEach(function (k) {
    var y = b.fields[k];
    if (!y || typeof y !== 'object') return;
    var x = o.fields[k];
    if (!x || (Number(y.at) || 0) > (Number(x.at) || 0)) o.fields[k] = y;
  });
  var seen = {};
  o.log.forEach(function (e) { if (e && e.id) seen[e.id] = e; });
  b.log.forEach(function (e) {
    if (!e || !e.id) return;
    if (!seen[e.id]) { o.log.push(e); seen[e.id] = e; }
    else if (e.undone && !seen[e.id].undone) seen[e.id].undone = true;
  });
  o.log.sort(function (p, q) { return (p.at || 0) - (q.at || 0); });
  if (o.log.length > REPORTS_LOG_MAX_) o.log = o.log.slice(-REPORTS_LOG_MAX_);
  o.rev = Math.max(o.rev || 0, b.rev || 0);
  return o;
}
