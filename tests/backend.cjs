const vm = require('vm'),
  fs = require('fs'),
  crypto = require('crypto');
function backend(file = require('path').resolve(__dirname, '../Code.gs')) {
  let now = Date.now(),
    sheets = new Map(),
    props = new Map(),
    cache = new Map(),
    files = new Map(),
    mail = [],
    held = false;
  function makeSheet(name, data = [[]]) {
    let cells = data,
      cols = 26;
    const sheet = {
      cells,
      getLastRow: () => (cells.length === 1 && !cells[0].length ? 0 : cells.length),
      getMaxColumns: () => cols,
      insertColumnsAfter: (at, n) => (cols += n),
      appendRow: (r) => cells.push(r.slice()),
      deleteRows: (r, n) => cells.splice(r - 1, n),
      deleteRow: (r) => cells.splice(r - 1, 1),
      setFrozenRows() {},
      getRange(row, col, n = 1, m = 1) {
        return {
          getValues: () =>
            Array.from({ length: n }, (_, i) =>
              Array.from({ length: m }, (_, j) => cells[row + i - 1]?.[col + j - 1] ?? '')
            ),
          setValues(values) {
            values.forEach((r, i) => {
              cells[row + i - 1] ??= [];
              r.forEach((v, j) => (cells[row + i - 1][col + j - 1] = v));
            });
            return this;
          },
          setValue(v) {
            cells[row - 1] ??= [];
            cells[row - 1][col - 1] = v;
            return this;
          },
        };
      },
    };
    sheets.set(name, sheet);
    return sheet;
  }
  const legacy = makeSheet('الملاحظات', [
    ['التاريخ', 'الاسم', 'السؤال', 'الصورة', 'الرد', 'صورة الرد', 'الحالة', 'الصف'],
    [new Date(now - 100000), 'طالب قديم خاص', 'سؤال قديم خاص', '', 'إجابة خاصة', '', 'تم الرد', 2],
    [new Date(now - 90000), 'طالب قديم عام', 'سؤال قديم منشور', '', 'رد قديم منشور', '', 'تم الرد', 3],
  ]);
  const properties = {
    getProperty: (k) => props.get(k) || null,
    setProperty(k, v) {
      props.set(k, String(v));
      return this;
    },
    deleteProperty(k) {
      props.delete(k);
    },
  };
  const blob = (bytes, type = 'text/plain') => ({
    getBytes: () => Array.from(bytes),
    getContentType: () => type,
  });
  const folder = {
    getId: () => 'folder',
    createFile(b) {
      const id = crypto.randomUUID(),
        f = {
          getId: () => id,
          getParents: () => {
            let available = true;
            return {
              hasNext: () => available,
              next: () => {
                available = false;
                return folder;
              },
            };
          },
          getBlob: () => b,
          setTrashed() {
            files.delete(id);
          },
        };
      files.set(id, f);
      return f;
    },
  };
  const context = {
    console,
    Date: class extends Date {
      constructor(...a) {
        super(...(a.length ? a : [now]));
      }
      static now() {
        return now;
      }
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => 'owner@example.com' }),
      getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }),
    },
    PropertiesService: { getScriptProperties: () => properties },
    CacheService: {
      getScriptCache: () => ({
        get(k) {
          const n = cache.get(k);
          return n && n.until > now ? n.value : null;
        },
        put(k, v, t) {
          cache.set(k, { value: v, until: now + t * 1000 });
        },
        remove: (k) => cache.delete(k),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock() {
          if (held) return false;
          held = true;
          return true;
        },
        releaseLock() {
          held = false;
        },
      }),
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (n) => sheets.get(n) || null,
        insertSheet: (n) => makeSheet(n, []),
      }),
      flush() {},
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      Charset: { UTF_8: 'utf8' },
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_, s) => Array.from(crypto.createHash('sha256').update(s).digest()),
      computeHmacSha256Signature: (s, k) => Array.from(crypto.createHmac('sha256', k).update(s).digest()),
      base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'),
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')),
      newBlob: (b, type) => blob(Buffer.from(b), type),
      formatDate: (d) => d.toISOString().slice(0, 10),
    },
    DriveApp: {
      createFolder: () => folder,
      getFolderById: () => folder,
      getFileById: (id) => {
        if (!files.has(id)) throw Error('missing file');
        return files.get(id);
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({
        text,
        setMimeType() {
          return this;
        },
      }),
    },
    Logger: { log() {} },
    MailApp: {
      sendEmail(message) {
        mail.push(message);
      },
      getRemainingDailyQuota: () => 100 - mail.length,
    },
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  const call = (d) => context.api(d);
  function init() {
    properties.setProperty('ADMIN_PASSWORD', 'Test-password-2026!');
    context.setupSystem();
    legacy.cells[2][10] = true;
    legacy.cells[2][11] = true;
  }
  return {
    context,
    call,
    init,
    legacy,
    mail,
    sheets,
    props,
    files,
    tick: (ms) => (now += ms),
    secret: () => crypto.randomBytes(32).toString('hex'),
    uuid: () => crypto.randomUUID(),
    ticket(device) {
      const r = call({ type: 'challenge', device });
      if (!r.success) throw Error(JSON.stringify(r));
      now += 1500;
      return r.ticket;
    },
  };
}
module.exports = { backend };
