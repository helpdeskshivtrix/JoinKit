// Minimal in-memory Apps Script + Sheets mock, enough to run JoinKit end to end.
const vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');
function makeEnv() {
  const books = {}; let bookSeq = 0;
  const cache = {}, props = {}, mails = [], drive = {}, ctr = { uuid: 0 };
  class Sheet {
    constructor(book, name) { this.book = book; this.name = name; this.cells = []; this.frozen = 0; this._maxRows = 1000; this._maxCols = 26; }
    getLastRow() { let l = 0; this.cells.forEach((r, i) => { if (r && r.some(v => v !== '' && v !== undefined)) l = i + 1; }); return l; }
    getLastColumn() { let m = 0; this.cells.forEach(r => { if (r) m = Math.max(m, r.length); }); return m; }
    getMaxRows() { return this._maxRows; } getMaxColumns() { return this._maxCols; }
    insertRowsAfter(a, n) { this._maxRows += n; } insertColumnsAfter(a, n) { this._maxCols += n; }
    setFrozenRows(n) { this.frozen = n; }
    getRange(r, c, nr, nc) {
      const sh = this; nr = nr || 1; nc = nc || 1;
      if (r + nr - 1 > sh._maxRows) throw new Error('range beyond max rows');
      const api = {
        setNumberFormat() { return api; }, setBackground() { return api; }, setFontColor() { return api; }, setFontWeight() { return api; },
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (sh.cells[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } out.push(row); } return out; },
        setValues(vals) { for (let i = 0; i < nr; i++) { sh.cells[r - 1 + i] = sh.cells[r - 1 + i] || []; for (let j = 0; j < nc; j++) sh.cells[r - 1 + i][c - 1 + j] = vals[i][j]; } return api; },
        setValue(v) { sh.cells[r - 1] = sh.cells[r - 1] || []; sh.cells[r - 1][c - 1] = v; return api; }
      };
      return api;
    }
    appendRow(arr) { const r = this.getLastRow() + 1; this.cells[r - 1] = arr.slice(); }
    deleteRow(r) { this.cells.splice(r - 1, 1); }
  }
  class Book {
    constructor(name) { this.id = 'BOOK' + (++bookSeq); this.name = name; this.sheets = []; books[this.id] = this; this.ins = this.sheets; }
    getId() { return this.id; } getName() { return this.name; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
    getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
    insertSheet(n) { const s = new Sheet(this, n); this.sheets.push(s); return s; }
    getSheets() { return this.sheets; } deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  }
  const lockState = { held: 0, count: 0 };
  const env = {
    console, Date, JSON, Math, Object, Array, String, Number, Error, isFinite, parseInt, parseFloat, RegExp,
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, v) => Array.from(crypto.createHash('sha256').update(String(v)).digest()).map(b => b > 127 ? b - 256 : b),
      computeHmacSha256Signature: (v, k) => { const kk = Array.isArray(k) ? Buffer.from(k.map(b => (b + 256) % 256)) : Buffer.from(String(k)); const vv = Array.isArray(v) ? Buffer.from(v.map(b => (b + 256) % 256)) : Buffer.from(String(v)); return Array.from(crypto.createHmac('sha256', kk).update(vv).digest()).map(b => b > 127 ? b - 256 : b); },
      newBlob: (d, m, n) => ({ getBytes: () => Array.from(Buffer.isBuffer(d) ? d : Array.isArray(d) ? Buffer.from(d.map(b => (b + 256) % 256)) : Buffer.from(String(d))), mime: m, name: n, data: d }),
      base64Decode: s => Array.from(Buffer.from(s, 'base64')).map(b => b > 127 ? b - 256 : b),
      base64Encode: b => Buffer.from(b.map(x => (x + 256) % 256)).toString('base64'),
      formatDate: (d, tz, fmt) => { const p = new Date(d.getTime() + 5.5 * 3600000); const z = n => String(n).padStart(2, '0'); const Y = p.getUTCFullYear(), M = z(p.getUTCMonth() + 1), D = z(p.getUTCDate()); const H = z(p.getUTCHours()), mi = z(p.getUTCMinutes()), s = z(p.getUTCSeconds()); if (fmt === 'u') return String(p.getUTCDay() || 7); return fmt.replace('yyyy', Y).replace('MM', M).replace('dd', D).replace('HH', H).replace('mm', mi).replace('ss', s); },
      DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 'UTF-8' }
    },
    CacheService: { getScriptCache: () => ({ get: k => (cache[k] && cache[k].exp > Date.now()) ? cache[k].v : null, put: (k, v, s) => { cache[k] = { v: String(v), exp: Date.now() + (s || 600) * 1000 }; }, remove: k => { delete cache[k]; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] === undefined ? null : props[k], setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { lockState.count++; lockState.held++; return true; }, releaseLock: () => { lockState.held--; } }) },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 1 } },
    SpreadsheetApp: { create: n => new Book(n), openById: id => { if (!books[id]) throw new Error('no such sheet'); return books[id]; } },
    MailApp: { getRemainingDailyQuota: () => 100 - mails.length, sendEmail: o => { mails.push(o); } },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => 'ok' }) },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => false }), createFolder: n => mkFolder(n), getFileById: id => drive[id] },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create() {} }) }), everyMinutes: () => ({ create() {} }), onWeekDay: () => ({ atHour: () => ({ create() {} }) }) }) }), WeekDay: { SUNDAY: 1 } },
    Logger: { log() {} }
  };
  function mkFolder(n) { const f = { n, getFoldersByName: () => ({ hasNext: () => false }), createFolder: x => mkFolder(x), getFiles: () => ({ hasNext: () => false }), createFile: blob => { const id = 'F' + (++ctr.uuid); const file = { getId: () => id, getBlob: () => ({ getBytes: () => blob.getBytes() }), setTrashed() {}, getDateCreated: () => new Date() }; drive[id] = file; return file; } }; return f; }
  vm.createContext(env);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'backend', 'Code.gs'), 'utf8') + `
;globalThis.__api = { doPost, dailyJobs, processMailQueue, flushOutbox_, initializeJoinKit, getAllTenants_ };`, env);
  const fresh = () => vm.runInContext('BOOK_MEMO_={};TBL_={};SETTINGS_MEMO_={};TENANT_MEMO_=null;OUTBOX_=[];', env);
  const api = env.__api;
  // every Apps Script execution starts with fresh globals; emulate that so memo bugs cannot hide
  ['doPost','dailyJobs','processMailQueue','initializeJoinKit'].forEach(n => { const f = api[n]; api[n] = function () { fresh(); return f.apply(null, arguments); }; });
  const post = (body) => JSON.parse(env.__api.doPost({ postData: { contents: JSON.stringify(body) } }).t);
  return { env, post, mails, books, props, lockState, cache };
}
module.exports = { makeEnv };
