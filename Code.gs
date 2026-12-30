/** صندوق التواصل — الأستاذ خليل البلوشي | الإصدار 6.0 «اسأل في عشر ثوانٍ» · واجهة API 4.0
 * جميع عمليات الإدارة تتطلب جلسة؛ الدوال المساعدة خاصة وتنتهي بشرطة سفلية.
 * ملف خادم كامل مستقل لواجهة GitHub: لا تحتاج إلى ملفات HTML هنا.
 * الإعداد: ADMIN_PASSWORD في الخصائص، ثم تشغيل setupSystem، ثم نشر إصدار جديد.
 * تنبيه البريد: شغّل authorizeEmailNotify مرة واحدة من المحرر للموافقة على إرسال البريد.
 * لا تجعل جدول البيانات أو مجلد الصور عامًا.
 */
const CONFIG = Object.freeze({
  SHEET_ID: '19s4770QnU-16ApEqj5M0eIWx_nKvKJTPFXy-Cn-43QE',
  SHEET_NAME: 'الملاحظات',
  MAX_TEXT: 2000,
  MAX_NAME: 100,
  MAX_IMAGE: 400 * 1024,
  PAGE_SIZE: 12,
  SESSION_SECONDS: 3600,
  TIMEZONE: 'Asia/Muscat',
});
const HEADERS = [
  'التاريخ',
  'الاسم',
  'الملاحظة',
  'صورة الملاحظة',
  'الرد',
  'صورة الرد',
  'الحالة',
  'رقم الصف القديم',
  'معرف ثابت',
  'بصمة المتابعة',
  'موافقة نشر السؤال',
  'منشور',
  'آخر تعديل',
  'نسخة السجل',
  'مؤرشف',
  'التصنيف',
  'معرف الإرسال',
  'نشر الصور',
  'محادثة عامة',
  'عدد الرسائل',
  'آخر مرسل',
  'آخر رسالة',
  'بريد التنبيه (سري)',
  'آخر تنبيه بريدي',
];
const C = {
  DATE: 0,
  NAME: 1,
  NOTE: 2,
  IMAGE: 3,
  REPLY: 4,
  REPLY_IMAGE: 5,
  STATUS: 6,
  ID: 8,
  RECEIPT: 9,
  CONSENT: 10,
  PUBLISHED: 11,
  UPDATED: 12,
  VERSION: 13,
  ARCHIVED: 14,
  CATEGORY: 15,
  REQUEST: 16,
  PUBLISH_IMAGES: 17,
  CHAT: 18,
  COUNT: 19,
  LAST_ROLE: 20,
  LAST_TEXT: 21,
  NOTIFY_EMAIL: 22,
  NOTIFIED_AT: 23,
};
const CATEGORIES = ['عام', 'القراءة', 'النصوص الأدبية', 'النحو والصرف', 'الإملاء', 'الأنشطة والاختبارات'];

/** فحص الاتصال: الخادم مستقل، والصفحات منشورة في GitHub. */
function doGet() {
  const configured = !!PropertiesService.getScriptProperties().getProperty('ADMIN_HASH');
  return json_({
    success: true,
    version: '4.0',
    configured: configured,
    message: configured
      ? 'نظام المراسلات يعمل — الأستاذ خليل البلوشي'
      : 'الكود مكتمل؛ شغّل setupSystem بعد إعداد ADMIN_PASSWORD.',
    website: 'https://omk811.github.io/info/',
    admin: 'https://omk811.github.io/info/admin.html',
  });
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let result;
  try {
    if (!e || !e.postData || e.postData.contents.length > 650000)
      fail_('BAD_REQUEST', 'طلب غير صالح أو كبير جدًا.');
    result = api(JSON.parse(e.postData.contents));
  } catch (err) {
    result = error_(err);
  }
  return json_(result);
}
/** مدخل موحد لجميع العمليات، مع التحقق من الصلاحيات في الخادم. */
function api(data) {
  try {
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail_('BAD_REQUEST', 'طلب غير صالح.');
    if (JSON.stringify(data).length > 650000) fail_('BAD_REQUEST', 'حجم الطلب أكبر من المسموح.');
    const type = String(data.type || '');
    if (['adminList', 'reply', 'archive', 'restore', 'logout'].indexOf(type) >= 0) auth_(data.token);
    switch (type) {
      case 'ownedUpdates':
        return ownedUpdates_(data);
      case 'notifyEmail':
        return notifyEmail_(data);
      case 'threads':
        return chatList_(data);
      case 'thread':
        return chatThread_(data);
      case 'newThread':
        return add_(Object.assign({}, data, { publicChat: true, consent: true }));
      case 'message':
        return chatMessage_(data);
      case 'messageImage':
        return chatImage_(data);
      case 'moderateMessage':
        auth_(data.token);
        return moderateMessage_(data);
      case 'pinReply':
        auth_(data.token);
        return markReply_(data, true);
      case 'helpful':
        return markReply_(data, false);
      case 'editReply':
        auth_(data.token);
        return editReply_(data);
      case 'publishThread':
        auth_(data.token);
        return publishThread_(data);
      case 'login':
        return login_(data);
      case 'logout':
        CacheService.getScriptCache().remove('session:' + sha_(data.token));
        return ok_({});
      case 'challenge':
        return challenge_(data);
      case 'add':
        return add_(data);
      case 'publicList':
        return list_(data, false);
      case 'adminList':
        return list_(data, true);
      case 'track':
        return track_(data);
      case 'image':
        return image_(data);
      case 'reply':
        return reply_(data);
      case 'deleteThread':
        auth_(data.token);
        return deleteThread_(data);
      case 'archive':
        return archive_(data, true);
      case 'restore':
        return archive_(data, false);
      default:
        fail_('UNSUPPORTED', 'حدّث الصفحة إلى الإصدار الجديد.');
    }
  } catch (err) {
    return error_(err);
  }
}

/** تشغيل يدوي في المحرر فقط. أدخل ADMIN_PASSWORD في خصائص النص البرمجي أولًا.
 * ينقل كلمة المرور إلى بصمة HMAC، ويضيف أعمدة الإصدار الجديد دون حذف بيانات قديمة.
 * لتغيير كلمة المرور: ضع ADMIN_PASSWORD جديدًا ثم أعد تشغيل هذه الدالة.
 */
/** تظهر في قائمة تشغيل المحرر؛ تمنع التهيئة من حساب زائر أو حساب آخر. */
function setupSystem() {
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const effective = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!active || !effective || active !== effective) {
    throw new Error('شغّل setupSystem من محرر Apps Script بالحساب الذي يملك النشر.');
  }
  return setupSystem_();
}

/** تشغيل يدوي مرة واحدة من المحرر للموافقة على صلاحية إرسال بريد التنبيه. */
function authorizeEmailNotify() {
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  const effective = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!active || !effective || active !== effective) {
    throw new Error('شغّل authorizeEmailNotify من محرر Apps Script بالحساب الذي يملك النشر.');
  }
  const remaining = MailApp.getRemainingDailyQuota();
  Logger.log('صلاحية بريد التنبيه جاهزة. الحصة المتبقية اليوم: ' + remaining);
  return { success: true, remaining: remaining };
}

function setupSystem_() {
  return locked_(function () {
    const p = PropertiesService.getScriptProperties();
    const password = p.getProperty('ADMIN_PASSWORD');
    if (password && (password.length < 12 || password.length > 128))
      fail_('SETUP', 'استخدم كلمة مرور جديدة من 12 إلى 128 حرفًا.');
    if (!password && !p.getProperty('ADMIN_HASH'))
      fail_('SETUP', 'أضف ADMIN_PASSWORD في خصائص النص البرمجي.');
    if (password) {
      p.setProperty('ADMIN_PEPPER', random_());
      p.setProperty('ADMIN_HASH', hmac_(password, p.getProperty('ADMIN_PEPPER')));
      p.deleteProperty('ADMIN_PASSWORD'); // لا تبقى كلمة المرور بصورتها الأصلية
    }
    const sheet = sheet_();
    const last = sheet.getLastRow();
    if (last) sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    else sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    if (last > 1) {
      const rows = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
      const extension = rows.map(function (r) {
        // الحقول القديمة A:H تبقى كما هي، والسجلات السابقة لا تُنشر تلقائيًا.
        if (!r[C.ID]) {
          r[C.ID] = Utilities.getUuid();
          r[C.RECEIPT] = '';
          r[C.CONSENT] = false;
          r[C.PUBLISHED] = false;
          r[C.UPDATED] = new Date();
          r[C.VERSION] = 1;
          r[C.ARCHIVED] = false;
          r[C.CATEGORY] = 'عام';
          r[C.REQUEST] = '';
          r[C.PUBLISH_IMAGES] = false;
        }
        return r.slice(8, 18);
      });
      sheet.getRange(2, 9, extension.length, 10).setValues(extension);
    }
    if (!p.getProperty('IMAGE_FOLDER_ID')) {
      const folder = DriveApp.createFolder('صور صندوق التواصل — الأستاذ خليل البلوشي');
      p.setProperty('IMAGE_FOLDER_ID', folder.getId());
    }
    messagesSheet_();
    p.setProperty('DATA_REV', Utilities.getUuid());
    CacheService.getScriptCache().remove('loginFailures');
    Logger.log('اكتملت التهيئة. السجلات القديمة محفوظة؛ انشر إصدارًا جديدًا من التطبيق.');
    return { success: true };
  });
}
function sheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME) || ss.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getMaxColumns() < HEADERS.length)
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADERS.length - sheet.getMaxColumns());
  return sheet;
}
function ready_() {
  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_HASH'))
    fail_('SETUP', 'النظام يحتاج إلى تشغيل setupSystem من المحرر.');
}
function rows_() {
  ready_();
  const s = sheet_();
  const n = s.getLastRow();
  return n < 2 ? [] : s.getRange(2, 1, n - 1, HEADERS.length).getValues();
}
function ok_(value) {
  return Object.assign(
    {
      success: true,
      version: '4.0',
      features: {
        conversations: true,
        publicQuestions: true,
        editReply: true,
        categoryStats: true,
        multiImages: true,
        pinReply: true,
        helpful: true,
        deleteThread: true,
        ownedUpdates: true,
        emailNotify: true,
      },
    },
    value
  );
}
function fail_(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}
function error_(err) {
  if (!err.code) console.error('خطأ داخلي: ' + String(err.message).slice(0, 160));
  return {
    success: false,
    code: err.code || 'SERVER',
    error: err.code ? err.message : 'تعذر إتمام العملية. حاول مجددًا.',
  };
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_('BUSY', 'النظام مشغول لحظيًا؛ حاول مجددًا.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function sha_(s) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
  );
}
function hmac_(s, key) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(String(s), String(key), Utilities.Charset.UTF_8)
  );
}
function random_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}
function equal_(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function login_(d) {
  ready_();
  return locked_(function () {
    const p = PropertiesService.getScriptProperties(),
      cache = CacheService.getScriptCache();
    const key = 'loginFailures',
      failures = Number(cache.get(key) || 0);
    if (failures >= 8) fail_('RATE_LIMIT', 'توقفت محاولات الدخول مؤقتًا. حاول بعد عشر دقائق.');
    if (
      typeof d.password !== 'string' ||
      d.password.length > 128 ||
      !equal_(hmac_(d.password, p.getProperty('ADMIN_PEPPER')), p.getProperty('ADMIN_HASH'))
    ) {
      cache.put(key, String(failures + 1), 600);
      fail_('LOGIN', 'بيانات الدخول غير صحيحة.');
    }
    cache.remove(key);
    const token = random_(),
      expires = Date.now() + CONFIG.SESSION_SECONDS * 1000;
    cache.put(
      'session:' + sha_(token),
      JSON.stringify({ expires: expires, epoch: sha_(p.getProperty('ADMIN_HASH')) }),
      CONFIG.SESSION_SECONDS
    );
    return ok_({ token: token, expires: expires });
  });
}
function auth_(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
    fail_('AUTH', 'انتهت جلسة الإدارة. سجّل الدخول مجددًا.');
  const raw = CacheService.getScriptCache().get('session:' + sha_(token));
  const session = raw && JSON.parse(raw);
  if (
    !session ||
    session.expires < Date.now() ||
    session.epoch !== sha_(PropertiesService.getScriptProperties().getProperty('ADMIN_HASH') || '')
  )
    fail_('AUTH', 'انتهت جلسة الإدارة. سجّل الدخول مجددًا.');
}
function device_(d) {
  if (typeof d.device !== 'string' || !/^[a-f0-9-]{36}$/.test(d.device))
    fail_('BAD_REQUEST', 'أعد فتح الصفحة ثم حاول مجددًا.');
  return d.device;
}
function rate_(key, limit, seconds) {
  const cache = CacheService.getScriptCache(),
    slot = key + ':' + Math.floor(Date.now() / (seconds * 1000));
  const count = Number(cache.get(slot) || 0);
  if (count >= limit) fail_('RATE_LIMIT', 'طلبات كثيرة؛ انتظر قليلًا ثم حاول مجددًا.');
  cache.put(slot, String(count + 1), seconds);
}
function challenge_(d) {
  ready_();
  return locked_(function () {
    const device = device_(d);
    rate_('challengeGlobal', 120, 60);
    rate_('challenge:' + device, 15, 600);
    const ticket = random_();
    CacheService.getScriptCache().put(
      'ticket:' + sha_(ticket),
      JSON.stringify({ device: device, time: Date.now() }),
      600
    );
    return ok_({ ticket: ticket });
  });
}
function text_(value, max, required) {
  if (typeof value !== 'string') fail_('VALIDATION', 'تحقق من النص المدخل.');
  const s = value.trim();
  if (s.length > max || (required && !s)) fail_('VALIDATION', 'تحقق من النص وطوله.');
  return s.replace(/\u0000/g, '');
}
function cell_(s) {
  return /^[=+\-@]/.test(String(s)) ? "'" + s : s;
}
function uuid_(s) {
  if (typeof s !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s))
    fail_('VALIDATION', 'معرف غير صالح.');
  return s;
}
function secret_(s) {
  if (typeof s !== 'string' || !/^[a-f0-9]{64}$/.test(s)) fail_('VALIDATION', 'رمز المتابعة غير صالح.');
  return s;
}
function bool_(v) {
  return v === true || v === 'TRUE';
}
function category_(v) {
  if (CATEGORIES.indexOf(v) < 0) fail_('VALIDATION', 'اختر تصنيفًا صحيحًا.');
  return v;
}
function imageBlob_(value) {
  if (!value) return null;
  if (typeof value !== 'string' || value.length > 560000) fail_('IMAGE', 'الصورة أكبر من المسموح.');
  const m = value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) fail_('IMAGE', 'استخدم صورة JPEG أو PNG أو WebP.');
  const bytes = Utilities.base64Decode(m[2]);
  if (!bytes.length || bytes.length > CONFIG.MAX_IMAGE)
    fail_('IMAGE', 'الصورة أكبر من 400 كيلوبايت بعد الضغط.');
  const b = bytes.map(function (n) {
    return n & 255;
  });
  const valid =
    m[1] === 'jpeg'
      ? b[0] === 255 && b[1] === 216 && b[2] === 255
      : m[1] === 'png'
        ? [137, 80, 78, 71, 13, 10, 26, 10].every(function (n, i) {
            return b[i] === n;
          })
        : b.slice(0, 4).join(',') === '82,73,70,70' && b.slice(8, 12).join(',') === '87,69,66,80';
  if (!valid) fail_('IMAGE', 'ملف الصورة غير صالح.');
  return Utilities.newBlob(bytes, 'image/' + m[1], 'attachment.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
}
function storeImage_(blob) {
  if (!blob) return '';
  const folder = PropertiesService.getScriptProperties().getProperty('IMAGE_FOLDER_ID');
  if (!folder) fail_('SETUP', 'أعد تشغيل التهيئة لإعداد الصور.');
  return 'drive:' + DriveApp.getFolderById(folder).createFile(blob).getId();
}
function rev_() {
  PropertiesService.getScriptProperties().setProperty('DATA_REV', Utilities.getUuid());
}
function add_(d) {
  ready_();
  const name = text_(d.name || 'متابع', CONFIG.MAX_NAME, true),
    note = text_(d.note, CONFIG.MAX_TEXT, true);
  const id = uuid_(d.requestId),
    secret = secret_(d.secret),
    device = device_(d),
    category = category_(d.category || 'عام');
  if (d.website) fail_('VALIDATION', 'طلب غير صالح.');
  const blob = imageInputs_(d);
  return locked_(function () {
    const s = sheet_(),
      rows = rows_();
    const duplicate = rows.find(function (r) {
      return r[C.REQUEST] === id;
    });
    if (duplicate) {
      if (!equal_(duplicate[C.RECEIPT], sha_(secret))) fail_('VALIDATION', 'معرف إرسال مستخدم.');
      return ok_({ id: duplicate[C.ID], receipt: duplicate[C.ID] + '.' + secret, duplicate: true });
    }
    const cache = CacheService.getScriptCache();
    if (typeof d.ticket !== 'string' || !/^[a-f0-9]{64}$/.test(d.ticket))
      fail_('TICKET', 'انتهت صلاحية الإرسال؛ حاول مجددًا.');
    const raw = cache.get('ticket:' + sha_(d.ticket)),
      ticket = raw && JSON.parse(raw);
    if (!ticket || ticket.device !== device || Date.now() - ticket.time < 1200)
      fail_('TICKET', 'انتظر لحظة ثم حاول الإرسال مجددًا.');
    rate_('addGlobal', 30, 60);
    rate_('add:' + device, 5, 600);
    const reference = storeImages_(blob),
      date = new Date();
    const r = [
      date,
      cell_(name),
      cell_(note),
      reference,
      '',
      '',
      'قيد المراجعة',
      '',
      id,
      sha_(secret),
      d.consent === true,
      d.publicChat === true,
      date,
      1,
      false,
      category,
      id,
      d.publicChat === true,
      d.publicChat === true,
      1,
      'student',
      cell_(note.slice(0, 100)),
      '',
      '',
    ];
    try {
      s.appendRow(r);
      SpreadsheetApp.flush();
    } catch (err) {
      trashImages_(reference);
      throw err;
    }
    cache.remove('ticket:' + sha_(d.ticket));
    rev_();
    return ok_({ id: id, receipt: id + '.' + secret });
  });
}
function plain_(r) {
  return {
    chat: bool_(r[C.CHAT]),
    id: r[C.ID],
    date: iso_(r[C.DATE]),
    name: String(r[C.NAME] || 'متابع'),
    note: String(r[C.NOTE] || ''),
    reply: String(r[C.REPLY] || ''),
    hasImage: !!r[C.IMAGE],
    hasReplyImage: !!r[C.REPLY_IMAGE],
    consent: bool_(r[C.CONSENT]),
    published: bool_(r[C.PUBLISHED]),
    publishImages: bool_(r[C.PUBLISH_IMAGES]),
    archived: bool_(r[C.ARCHIVED]),
    category: r[C.CATEGORY] || 'عام',
    version: Number(r[C.VERSION]) || 1,
    updated: iso_(r[C.UPDATED]),
  };
}
function public_(r) {
  const n = plain_(r);
  n.name = bool_(r[C.CHAT]) ? String(r[C.NAME] || 'متابع') : 'سؤال من متابع';
  n.hasImage = n.hasImage && n.publishImages;
  n.hasReplyImage = n.hasReplyImage && n.publishImages;
  delete n.consent;
  delete n.archived;
  delete n.version;
  delete n.published;
  delete n.publishImages;
  return n;
}
function iso_(value) {
  const d = new Date(value);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}
function eligible_(r) {
  return (
    bool_(r[C.CONSENT]) &&
    bool_(r[C.PUBLISHED]) &&
    !bool_(r[C.ARCHIVED]) &&
    (bool_(r[C.CHAT]) || !!String(r[C.REPLY] || '').trim())
  );
}
function list_(d, admin) {
  const q = text_(d.q || '', 120, false).toLowerCase(),
    filter = String(d.filter || 'all'),
    category = d.category || '';
  const page = Math.max(1, Math.min(100000, Math.floor(Number(d.page) || 1)));
  const revision = PropertiesService.getScriptProperties().getProperty('DATA_REV') || '0';
  const key = 'list:' + sha_(JSON.stringify([revision, admin, q, filter, category, page]));
  const cache = CacheService.getScriptCache(),
    saved = cache.get(key);
  if (saved) return JSON.parse(saved);
  const rows = rows_();
  let list = admin ? rows : rows.filter(eligible_);
  const stats = admin
    ? {
        total: rows.filter((r) => !bool_(r[C.ARCHIVED])).length,
        pending: rows.filter((r) => !bool_(r[C.ARCHIVED]) && !String(r[C.REPLY] || '').trim()).length,
        replied: rows.filter((r) => !bool_(r[C.ARCHIVED]) && !!String(r[C.REPLY] || '').trim()).length,
        archived: rows.filter((r) => bool_(r[C.ARCHIVED])).length,
      }
    : null;
  if (admin)
    list = list.filter(function (r) {
      return filter === 'archived' ? bool_(r[C.ARCHIVED]) : !bool_(r[C.ARCHIVED]);
    });
  if (admin && filter === 'pending') list = list.filter((r) => !String(r[C.REPLY] || '').trim());
  if (admin && filter === 'replied') list = list.filter((r) => !!String(r[C.REPLY] || '').trim());
  if (category) list = list.filter((r) => r[C.CATEGORY] === category);
  if (q)
    list = list.filter(function (r) {
      return [admin ? r[C.NAME] : '', r[C.NOTE], r[C.REPLY]].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  list.sort((a, b) => new Date(b[C.DATE]) - new Date(a[C.DATE]));
  const total = list.length,
    pages = Math.max(1, Math.ceil(total / CONFIG.PAGE_SIZE)),
    current = Math.min(page, pages);
  const result = ok_({
    data: list
      .slice((current - 1) * CONFIG.PAGE_SIZE, current * CONFIG.PAGE_SIZE)
      .map(admin ? plain_ : public_),
    total: total,
    page: current,
    pages: pages,
    stats: stats,
  });
  const json = JSON.stringify(result);
  if (Utilities.newBlob(json).getBytes().length < 90000) cache.put(key, json, 45);
  return result;
}
function record_(id) {
  uuid_(id);
  ready_();
  const sheet = sheet_(),
    last = sheet.getLastRow(),
    cache = CacheService.getScriptCache();
  const key = 'row:' + id;
  const hint = Number(cache.get(key));
  if (hint >= 2 && hint <= last) {
    const value = sheet.getRange(hint, 1, 1, HEADERS.length).getValues()[0];
    if (value[C.ID] === id) return { row: hint, value };
  }
  const ids = last < 2 ? [] : sheet.getRange(2, C.ID + 1, last - 1, 1).getValues();
  const row = ids.findIndex((pair) => pair[0] === id) + 2;
  if (row < 2) fail_('NOT_FOUND', 'لم يتم العثور على الرسالة.');
  const value = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  if (value[C.ID] !== id) fail_('CONFLICT', 'تغيّرت القائمة. حاول مرة أخرى.');
  cache.put(key, String(row), 600);
  return { row, value };
}
function receipt_(d, r) {
  secret_(d.secret);
  if (!r[C.RECEIPT] || !equal_(r[C.RECEIPT], sha_(d.secret))) fail_('NOT_FOUND', 'رمز المتابعة غير صحيح.');
}
// ===== تنبيه البريد عند رد الأستاذ؛ البريد سري ولا يخرج في أي استجابة =====
function validEmail_(value) {
  if (typeof value !== 'string') fail_('VALIDATION', 'اكتب بريدًا إلكترونيًا صحيحًا.');
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    /^[=+\-@]/.test(email) ||
    !/^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)
  )
    fail_('VALIDATION', 'اكتب بريدًا إلكترونيًا صحيحًا.');
  return email;
}
function notifyEmail_(d) {
  const email = validEmail_(d.email);
  if (d.device !== undefined) device_(d);
  return locked_(function () {
    const record = record_(d.id),
      r = record.value;
    receipt_(d, r); // صاحب السؤال وحده، بمفتاح جهازه
    if (bool_(r[C.ARCHIVED])) fail_('ARCHIVED', 'أُغلقت هذه المحادثة.');
    rate_('notifyGlobal', 30, 60);
    rate_('notifyThread:' + d.id, 5, 600);
    rate_('notifyMail:' + sha_(email), 5, 3600);
    const existing = String(r[C.NOTIFY_EMAIL] || '').trim().toLowerCase();
    if (existing === email) return ok_({ notify: true, already: true });
    if (existing) fail_('VALIDATION', 'سُجّل بريد تنبيه لهذا السؤال من قبل.');
    const sheet = sheet_();
    if (!sheet.getRange(1, C.NOTIFY_EMAIL + 1).getValues()[0][0])
      sheet.getRange(1, C.NOTIFY_EMAIL + 1, 1, 2).setValues([HEADERS.slice(C.NOTIFY_EMAIL)]);
    sheet.getRange(record.row, C.NOTIFY_EMAIL + 1).setValue(email);
    SpreadsheetApp.flush();
    return ok_({ notify: true });
  });
}
/** يُستدعى بعد حفظ رد الأستاذ فقط؛ فشله لا يفشل الرد أبدًا. */
function notifyTeacherReply_(id) {
  try {
    const record = record_(id),
      r = record.value,
      email = String(r[C.NOTIFY_EMAIL] || '').trim().toLowerCase();
    if (!email || bool_(r[C.ARCHIVED])) return;
    validEmail_(email);
    const last = new Date(r[C.NOTIFIED_AT]).getTime();
    if (!isNaN(last) && Date.now() - last < 15 * 60 * 1000) return; // ردود متتابعة = بريد واحد
    const props = PropertiesService.getScriptProperties(),
      dayKey =
        'NOTIFY_COUNT_' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'),
      sent = Number(props.getProperty(dayKey) || 0);
    if (sent >= 80) return; // سقف يومي يحفظ حصة البريد
    if (MailApp.getRemainingDailyQuota() < 1) return;
    const link = 'https://omk811.github.io/info/#thread=' + id;
    MailApp.sendEmail({
      to: email,
      name: 'الأستاذ خليل البلوشي',
      subject: 'ردّ الأستاذ خليل على سؤالك',
      body:
        'أهلًا بك،\n\nردّ الأستاذ خليل البلوشي على سؤالك في صندوق التواصل.\n\nافتح المحادثة لقراءة الرد:\n' +
        link +
        '\n\nصندوق التواصل — الأستاذ خليل البلوشي · الصف الخامس',
      htmlBody:
        '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#fbf6ea;padding:24px;color:#17302b">' +
        '<div style="max-width:520px;margin:auto;background:#fffdf7;border:1px solid #e7dcbd;border-top:5px solid #c9a227;border-radius:18px;padding:26px">' +
        '<p style="margin:0 0 6px;color:#0a6b5e;font-weight:bold">صندوق التواصل</p>' +
        '<h2 style="margin:0 0 12px;color:#064e4a">ردّ الأستاذ خليل على سؤالك</h2>' +
        '<p style="line-height:1.9">أهلًا بك، وصل رد الأستاذ خليل البلوشي على سؤالك. افتح المحادثة لقراءته ومتابعة الحوار من جهازك.</p>' +
        '<p style="text-align:center;margin:22px 0 8px"><a href="' +
        link +
        '" style="background:#064e4a;color:#ffe9a8;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold">افتح المحادثة</a></p>' +
        '<p style="color:#5c6f68;font-size:13px;text-align:center">الأستاذ خليل البلوشي · الصف الخامس</p>' +
        '</div></div>',
    });
    sheet_().getRange(record.row, C.NOTIFIED_AT + 1).setValue(new Date());
    props.setProperty(dayKey, String(sent + 1));
    SpreadsheetApp.flush();
  } catch (err) {
    console.error('تعذر إرسال تنبيه البريد: ' + String(err && err.message).slice(0, 160));
  }
}
function track_(d) {
  const r = record_(d.id).value;
  receipt_(d, r);
  if (bool_(r[C.ARCHIVED]))
    return ok_({
      data: { id: r[C.ID], archived: true, note: 'تم إغلاق هذه الرسالة.', reply: '', date: iso_(r[C.DATE]) },
    });
  const n = plain_(r);
  delete n.name;
  delete n.consent;
  delete n.published;
  delete n.publishImages;
  delete n.version;
  return ok_({ data: n });
}
function image_(d) {
  const r = record_(d.id).value;
  if (d.token) auth_(d.token);
  else if (d.secret) {
    receipt_(d, r);
    if (bool_(r[C.ARCHIVED])) fail_('NOT_FOUND', 'الرسالة مغلقة.');
  } else if (!eligible_(r) || !bool_(r[C.PUBLISH_IMAGES])) fail_('AUTH', 'الصورة غير متاحة للعامة.');
  if (['question', 'reply'].indexOf(d.which) < 0) fail_('VALIDATION', 'طلب صورة غير صالح.');
  const ref = imageRef_(r[d.which === 'reply' ? C.REPLY_IMAGE : C.IMAGE], d.index);
  if (!ref) fail_('NOT_FOUND', 'لا توجد صورة.');
  if (ref.indexOf('data:image/') === 0) {
    imageBlob_(ref);
    return ok_({ image: ref });
  }
  if (ref.indexOf('drive:') !== 0) fail_('IMAGE', 'صيغة صورة قديمة غير مدعومة؛ أعد رفعها من الإدارة.');
  const blob = DriveApp.getFileById(ref.slice(6)).getBlob();
  if (blob.getBytes().length > CONFIG.MAX_IMAGE) fail_('IMAGE', 'الصورة أكبر من المسموح.');
  return ok_({
    image: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()),
  });
}
function reply_(d) {
  const reply = text_(d.reply, CONFIG.MAX_TEXT, true),
    blob = imageBlob_(d.image);
  const result = locked_(function () {
    auth_(d.token);
    const record = record_(d.id),
      r = record.value;
    if (bool_(r[C.ARCHIVED])) fail_('ARCHIVED', 'استعد الرسالة من الأرشيف أولًا.');
    if (bool_(r[C.CHAT])) fail_('CHAT', 'استخدم إرسال رسالة داخل المحادثة.');
    if (Number(d.version) !== Number(r[C.VERSION]))
      fail_('CONFLICT', 'تغيّرت الرسالة. حدّث القائمة قبل الحفظ؛ مسودتك محفوظة.');
    if (d.published === true && !bool_(r[C.CONSENT]))
      fail_('CONSENT', 'صاحب السؤال اختار رسالة خاصة؛ لا يمكن نشرها.');
    const newRef = blob ? storeImage_(blob) : d.removeImage === true ? '' : r[C.REPLY_IMAGE];
    r[C.REPLY] = cell_(reply);
    r[C.REPLY_IMAGE] = newRef;
    r[C.STATUS] = 'تم الرد';
    r[C.PUBLISHED] = d.published === true;
    r[C.LAST_ROLE] = 'teacher';
    r[C.LAST_TEXT] = cell_(reply.slice(0, 100));
    r[C.COUNT] = Math.max(2, Number(r[C.COUNT]) || 0);
    r[C.PUBLISH_IMAGES] = d.published === true && d.publishImages === true;
    r[C.UPDATED] = new Date();
    r[C.VERSION] = Number(r[C.VERSION]) + 1;
    try {
      sheet_().getRange(record.row, 1, 1, HEADERS.length).setValues([r]);
      SpreadsheetApp.flush();
    } catch (err) {
      if (blob && String(newRef).indexOf('drive:') === 0)
        try {
          DriveApp.getFileById(newRef.slice(6)).setTrashed(true);
        } catch (_) {}
      throw err;
    }
    rev_();
    return ok_({ data: plain_(r) });
  });
  notifyTeacherReply_(d.id);
  return result;
}
function archive_(d, value) {
  return locked_(function () {
    auth_(d.token);
    const record = record_(d.id),
      r = record.value;
    if (Number(d.version) !== Number(r[C.VERSION]))
      fail_('CONFLICT', 'تغيّرت الرسالة؛ حدّث القائمة قبل تنفيذ العملية.');
    r[C.ARCHIVED] = value;
    r[C.PUBLISHED] = !value && bool_(r[C.CHAT]);
    r[C.PUBLISH_IMAGES] = !value && bool_(r[C.CHAT]);
    r[C.UPDATED] = new Date();
    r[C.VERSION] = Number(r[C.VERSION]) + 1;
    sheet_().getRange(record.row, 1, 1, HEADERS.length).setValues([r]);
    SpreadsheetApp.flush();
    rev_();
    return ok_({});
  });
}

// ===== محادثات عامة متسلسلة؛ لا تغيير في خصوصية أي سجل قديم =====
const MESSAGE_HEADERS = [
  'معرف الرسالة',
  'معرف المحادثة',
  'التاريخ',
  'المرسل',
  'النص',
  'الصورة',
  'معرف الطلب',
  'مخفية',
  'مثبتة',
  'مفيدة',
  'تاريخ التعديل',
];
function messagesSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  let sheet = ss.getSheetByName('ردود المحادثات');
  if (!sheet) {
    sheet = ss.insertSheet('ردود المحادثات');
    sheet.appendRow(MESSAGE_HEADERS);
    sheet.setFrozenRows(1);
  }
  if (sheet.getMaxColumns() < MESSAGE_HEADERS.length)
    sheet.insertColumnsAfter(sheet.getMaxColumns(), MESSAGE_HEADERS.length - sheet.getMaxColumns());
  if (sheet.getRange(1, 9, 1, 3).getValues()[0][0] !== MESSAGE_HEADERS[8])
    sheet.getRange(1, 9, 1, 3).setValues([MESSAGE_HEADERS.slice(8)]);
  return sheet;
}
function messageRows_() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID),
    sheet = ss.getSheetByName('ردود المحادثات');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, Math.min(sheet.getMaxColumns(), MESSAGE_HEADERS.length))
    .getValues();
}
function chatAccess_(d, r) {
  if (d.token) {
    auth_(d.token);
    return 'admin';
  }
  if (d.secret) {
    receipt_(d, r);
    if (bool_(r[C.ARCHIVED])) fail_('ARCHIVED', 'أُغلقت هذه المحادثة.');
    return 'owner';
  }
  if (!eligible_(r)) fail_('NOT_FOUND', 'هذه المحادثة غير متاحة للعامة.');
  return 'public';
}
function chatSummary_(r, admin) {
  const n = admin ? plain_(r) : public_(r);
  n.isPublic = eligible_(r);
  n.count = Number(r[C.COUNT]) || (n.reply ? 2 : 1);
  n.lastRole = r[C.LAST_ROLE] || (n.reply ? 'teacher' : 'student');
  n.lastText = String(r[C.LAST_TEXT] || n.reply || n.note).slice(0, 120);
  n.updated = iso_(r[C.UPDATED] || r[C.DATE]);
  return n;
}
// Verify each receipt independently. No child message scans or attachment data.
function ownedUpdates_(d) {
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 50)
    fail_('VALIDATION', 'دفعة غير صالحة.');
  const wanted = new Map(d.items.map((item) => [uuid_(item.id), sha_(secret_(item.secret))]));
  const data = [];
  for (const row of rows_()) {
    const hash = wanted.get(row[C.ID]);
    if (hash && !bool_(row[C.ARCHIVED]) && equal_(row[C.RECEIPT], hash)) data.push(chatSummary_(row, false));
  }
  return ok_({ data });
}

function chatList_(d) {
  const admin = !!d.token;
  if (admin) auth_(d.token);
  const q = text_(d.q || '', 120, false).toLowerCase(),
    filter = d.filter || 'all';
  const revision = PropertiesService.getScriptProperties().getProperty('DATA_REV') || '0';
  const page = Math.max(1, Math.floor(Number(d.page) || 1));
  const key = 'chatList:' + sha_(JSON.stringify([revision, admin, q, filter, page]));
  const cache = CacheService.getScriptCache(),
    cached = cache.get(key);
  if (cached) return JSON.parse(cached);
  const rows = rows_(),
    stats = { total: 0, pending: 0, replied: 0, archived: 0, categories: {} };
  rows.forEach(function (r) {
    if (bool_(r[C.ARCHIVED])) stats.archived++;
    else {
      stats.total++;
      const cat = CATEGORIES.includes(r[C.CATEGORY]) ? r[C.CATEGORY] : 'عام';
      stats.categories[cat] = (stats.categories[cat] || 0) + 1;
      if ((r[C.LAST_ROLE] || (String(r[C.REPLY] || '').trim() ? 'teacher' : 'student')) === 'student')
        stats.pending++;
      else stats.replied++;
    }
  });
  let list = rows.filter((r) =>
    admin ? (filter === 'archived' ? bool_(r[C.ARCHIVED]) : !bool_(r[C.ARCHIVED])) : eligible_(r)
  );
  if (filter === 'pending')
    list = list.filter(
      (r) => (r[C.LAST_ROLE] || (String(r[C.REPLY] || '').trim() ? 'teacher' : 'student')) === 'student'
    );
  if (filter === 'replied')
    list = list.filter(
      (r) => (r[C.LAST_ROLE] || (String(r[C.REPLY] || '').trim() ? 'teacher' : 'student')) === 'teacher'
    );
  if (q)
    list = list.filter(
      (r) =>
        [bool_(r[C.CHAT]) || admin ? r[C.NAME] : '', r[C.NOTE], r[C.REPLY], r[C.LAST_TEXT], r[C.CATEGORY]]
          .join(' ')
          .toLowerCase()
          .indexOf(q) >= 0
    );
  list.sort((a, b) => new Date(b[C.UPDATED] || b[C.DATE]) - new Date(a[C.UPDATED] || a[C.DATE]));
  const total = list.length,
    pages = Math.max(1, Math.ceil(total / CONFIG.PAGE_SIZE)),
    current = Math.min(page, pages);
  const result = ok_({
    data: list
      .slice((current - 1) * CONFIG.PAGE_SIZE, current * CONFIG.PAGE_SIZE)
      .map((r) => chatSummary_(r, admin)),
    page: current,
    pages: pages,
    total: total,
    stats: admin ? stats : null,
  });
  const value = JSON.stringify(result);
  if (Utilities.newBlob(value).getBytes().length < 90000) cache.put(key, value, 15);
  return result;
}
function threadMessages_(r, children, admin) {
  const messages = [
    {
      id: r[C.ID] + '/question',
      role: 'student',
      text: String(r[C.NOTE] || ''),
      date: iso_(r[C.DATE]),
      hasImage: !!r[C.IMAGE],
      imageCount: imageCount_(r[C.IMAGE]),
      which: 'question',
      legacy: true,
    },
  ];
  if (!bool_(r[C.CHAT]) && String(r[C.REPLY] || '').trim())
    messages.push({
      id: r[C.ID] + '/reply',
      role: 'teacher',
      text: String(r[C.REPLY]),
      date: iso_(r[C.DATE]),
      hasImage: !!r[C.REPLY_IMAGE],
      imageCount: imageCount_(r[C.REPLY_IMAGE]),
      which: 'reply',
      legacy: true,
    });
  children
    .filter((m) => m[1] === r[C.ID] && (admin || !bool_(m[7])))
    .forEach((m) =>
      messages.push({
        id: m[0],
        role: m[3],
        text: String(m[4] || ''),
        date: iso_(m[2]),
        hasImage: !!m[5],
        imageCount: imageCount_(m[5]),
        hidden: bool_(m[7]),
        pinned: bool_(m[8]),
        helpful: bool_(m[9]),
        edited: iso_(m[10]),
        legacy: false,
      })
    );
  return messages;
}
function chatThread_(d) {
  const revision = PropertiesService.getScriptProperties().getProperty('DATA_REV');
  const r = record_(d.id).value,
    access = chatAccess_(d, r),
    admin = access === 'admin';
  if (!d.before && revision && d.revision === revision) return ok_({ unchanged: true });
  let messages = threadMessages_(r, messageRows_(), admin);
  if (access === 'public' && !bool_(r[C.PUBLISH_IMAGES]))
    messages.forEach((m) => {
      m.hasImage = false;
      m.imageCount = 0;
    });
  let end = messages.length;
  if (d.before) {
    const index = messages.findIndex((m) => m.id === d.before);
    if (index >= 0) end = index;
  }
  const start = Math.max(0, end - 40),
    n = chatSummary_(r, admin);
  return ok_({
    revision,
    data: n,
    messages: messages.slice(start, end),
    hasEarlier: start > 0,
    canReply: admin || access === 'owner',
    totalMessages: messages.length,
    pinned: messages.filter((m) => m.pinned && !m.hidden).map((m) => ({ id: m.id, text: m.text })),
    canHelpful: access === 'owner' && eligible_(r),
  });
}
function validateTicket_(d) {
  const device = device_(d),
    cache = CacheService.getScriptCache();
  if (typeof d.ticket !== 'string' || !/^[a-f0-9]{64}$/.test(d.ticket))
    fail_('TICKET', 'أعد الإرسال بعد لحظة.');
  const raw = cache.get('ticket:' + sha_(d.ticket)),
    ticket = raw && JSON.parse(raw);
  if (!ticket || ticket.device !== device || Date.now() - ticket.time < 1200)
    fail_('TICKET', 'أعد الإرسال بعد لحظة.');
  rate_('chatGlobal', 60, 60);
  rate_('chat:' + device, 20, 600);
}
function syncChat_(record, children) {
  const r = record.value,
    visible = children.filter((m) => m[1] === r[C.ID] && !bool_(m[7]));
  const last = visible.length ? visible[visible.length - 1] : null;
  r[C.COUNT] = 1 + (!bool_(r[C.CHAT]) && String(r[C.REPLY] || '').trim() ? 1 : 0) + visible.length;
  r[C.LAST_ROLE] = last ? last[3] : !bool_(r[C.CHAT]) && r[C.REPLY] ? 'teacher' : 'student';
  r[C.LAST_TEXT] = last ? last[4] : !bool_(r[C.CHAT]) && r[C.REPLY] ? r[C.REPLY] : r[C.NOTE];
  if (bool_(r[C.CHAT])) {
    const teachers = visible.filter((m) => m[3] === 'teacher');
    const teacher = teachers[teachers.length - 1];
    r[C.REPLY] = teacher ? teacher[4] : '';
    r[C.REPLY_IMAGE] = teacher ? teacher[5] : '';
  }
  r[C.STATUS] = r[C.LAST_ROLE] === 'student' ? 'بانتظار الرد' : 'تم الرد';
  r[C.UPDATED] = last ? last[2] : r[C.DATE];
  r[C.VERSION] = (Number(r[C.VERSION]) || 1) + 1;
  sheet_().getRange(record.row, 1, 1, HEADERS.length).setValues([r]);
  SpreadsheetApp.flush();
  rev_();
}
function chatMessage_(d) {
  const id = uuid_(d.id),
    requestId = uuid_(d.requestId),
    message = text_(d.message, CONFIG.MAX_TEXT, true),
    blob = imageInputs_(d);
  let teacherReply = false;
  const result = locked_(function () {
    const record = record_(id),
      r = record.value,
      access = chatAccess_(d, r);
    if (access === 'public') fail_('AUTH', 'يمكن لصاحب السؤال فقط إضافة رد من جهازه.');
    if (bool_(r[C.ARCHIVED])) fail_('ARCHIVED', 'المحادثة مؤرشفة.');
    const rows = messageRows_(),
      duplicate = rows.find((m) => m[1] === id && m[6] === requestId);
    if (duplicate) {
      if (duplicate[3] !== (access === 'admin' ? 'teacher' : 'student'))
        fail_('VALIDATION', 'معرف طلب مستخدم.');
      syncChat_(record, rows);
      return ok_({ id: duplicate[0], duplicate: true });
    }
    if (access !== 'admin') validateTicket_(d);
    const image = storeImages_(blob),
      messageId = Utilities.getUuid();
    const row = [
      messageId,
      id,
      new Date(),
      access === 'admin' ? 'teacher' : 'student',
      cell_(message),
      image,
      requestId,
      false,
      false,
      false,
      '',
    ];
    try {
      messagesSheet_().appendRow(row);
      SpreadsheetApp.flush();
    } catch (err) {
      trashImages_(image);
      throw err;
    }
    rows.push(row);
    syncChat_(record, rows);
    teacherReply = access === 'admin';
    if (access !== 'admin') CacheService.getScriptCache().remove('ticket:' + sha_(d.ticket));
    return ok_({ id: messageId });
  });
  if (teacherReply) notifyTeacherReply_(id);
  return result;
}
function chatImage_(d) {
  const r = record_(d.id).value,
    access = chatAccess_(d, r);
  if (access === 'public' && !bool_(r[C.PUBLISH_IMAGES])) fail_('AUTH', 'الصورة غير منشورة.');
  if (d.which) return image_(d);
  uuid_(d.messageId);
  const message = messageRows_().find((m) => m[0] === d.messageId && m[1] === r[C.ID]);
  if (!message || (bool_(message[7]) && access !== 'admin')) fail_('NOT_FOUND', 'الصورة غير متاحة.');
  const reference = imageRef_(message[5], d.index);
  if (!reference.startsWith('drive:')) fail_('NOT_FOUND', 'لا توجد صورة.');
  const blob = DriveApp.getFileById(reference.slice(6)).getBlob(),
    bytes = blob.getBytes();
  if (bytes.length > CONFIG.MAX_IMAGE) fail_('IMAGE', 'الصورة أكبر من المسموح.');
  return ok_({ image: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(bytes) });
}
function moderateMessage_(d) {
  return locked_(function () {
    auth_(d.token);
    uuid_(d.messageId);
    const record = record_(d.id),
      rows = messageRows_(),
      index = rows.findIndex((m) => m[0] === d.messageId && m[1] === d.id);
    if (index < 0) fail_('NOT_FOUND', 'الرسالة غير موجودة.');
    rows[index][7] = d.hidden === true;
    messagesSheet_()
      .getRange(index + 2, 8)
      .setValue(rows[index][7]);
    SpreadsheetApp.flush();
    syncChat_(record, rows);
    return ok_({});
  });
}

function publishThread_(d) {
  return locked_(function () {
    auth_(d.token);
    const record = record_(d.id),
      r = record.value;
    if (!bool_(r[C.CONSENT])) fail_('CONSENT', 'هذه رسالة قديمة خاصة؛ لا توجد موافقة على نشرها.');
    if (bool_(r[C.ARCHIVED])) fail_('ARCHIVED', 'استعد المحادثة أولًا.');
    if (Number(d.version) !== Number(r[C.VERSION]))
      fail_('CONFLICT', 'تغيّرت المحادثة؛ حدّثها ثم أعد المحاولة.');
    r[C.PUBLISHED] = true;
    r[C.VERSION] = (Number(r[C.VERSION]) || 1) + 1;
    sheet_().getRange(record.row, 1, 1, HEADERS.length).setValues([r]);
    SpreadsheetApp.flush();
    rev_();
    return ok_({});
  });
}

// تعديل رد المعلم فقط، مع تحقق من النسخة السابقة لمنع ضياع تعديل متزامن.
function editReply_(d) {
  const text = text_(d.message, CONFIG.MAX_TEXT, true);
  return locked_(function () {
    auth_(d.token);
    uuid_(d.messageId);
    const record = record_(d.id),
      rows = messageRows_(),
      i = rows.findIndex((m) => m[0] === d.messageId && m[1] === d.id && m[3] === 'teacher');
    if (i < 0) fail_('NOT_FOUND', 'الرد غير موجود.');
    if (bool_(record.value[C.ARCHIVED])) fail_('ARCHIVED', 'المحادثة مؤرشفة.');
    if (Number(d.version) !== Number(record.value[C.VERSION]))
      fail_('CONFLICT', 'تغيرت المحادثة؛ حدّثها أولًا.');
    rows[i][4] = cell_(text);
    messagesSheet_()
      .getRange(i + 2, 5)
      .setValue(rows[i][4]);
    messagesSheet_()
      .getRange(i + 2, 11)
      .setValue(new Date());
    SpreadsheetApp.flush();
    syncChat_(record, rows);
    return ok_({});
  });
}

function imageInputs_(d) {
  if (d.images === undefined) return d.image ? [imageBlob_(d.image)] : [];
  if (!Array.isArray(d.images) || d.images.length > 3 || d.image)
    fail_('IMAGE', 'يمكن إرفاق ثلاث صور كحد أقصى.');
  return d.images.map((v) => {
    if (!v) fail_('IMAGE', 'صورة غير صالحة.');
    return imageBlob_(v);
  });
}
function storeImages_(blobs) {
  const refs = [];
  try {
    for (const b of blobs) refs.push(storeImage_(b));
    return refs.join('|');
  } catch (e) {
    trashImages_(refs.join('|'));
    throw e;
  }
}
function trashImages_(refs) {
  String(refs || '')
    .split('|')
    .forEach((ref) => {
      if (ref.startsWith('drive:'))
        try {
          DriveApp.getFileById(ref.slice(6)).setTrashed(true);
        } catch (_) {}
    });
}
function imageCount_(refs) {
  return refs ? String(refs).split('|').length : 0;
}
function imageRef_(refs, index) {
  const i = index === undefined ? 0 : Number(index);
  if (!Number.isInteger(i) || i < 0 || i > 2) fail_('IMAGE', 'رقم الصورة غير صالح.');
  return String(refs || '').split('|')[i] || '';
}
function markReply_(d, pin) {
  return locked_(function () {
    const record = record_(d.id),
      r = record.value,
      access = chatAccess_(d, r);
    if (
      bool_(r[C.ARCHIVED]) ||
      (!pin && (access !== 'owner' || !eligible_(r))) ||
      (pin && access !== 'admin')
    )
      fail_('AUTH', 'العملية غير متاحة.');
    uuid_(d.messageId);
    const rows = messageRows_(),
      i = rows.findIndex((m) => m[0] === d.messageId && m[1] === d.id && m[3] === 'teacher' && !bool_(m[7]));
    if (i < 0) fail_('NOT_FOUND', 'الرد غير متاح.');
    const col = pin ? 9 : 10;
    messagesSheet_()
      .getRange(i + 2, col)
      .setValue(d.value === true);
    SpreadsheetApp.flush();
    rev_();
    return ok_({});
  });
}

// Delete the selected question and its conversation. Require administrator and current version.
function deleteThread_(d) {
  return locked_(function () {
    auth_(d.token);
    const record = record_(d.id);
    if (Number(d.version) !== Number(record.value[C.VERSION]))
      fail_('CONFLICT', 'تغيرت المحادثة؛ حدّثها قبل الحذف.');
    const children = [],
      owned = new Set(),
      retained = new Set();
    function collect(id, refs) {
      const target = id === d.id ? owned : retained;
      for (const ref of String(refs || '').split('|')) if (ref.startsWith('drive:')) target.add(ref.slice(6));
    }
    for (const row of rows_()) {
      collect(row[C.ID], row[C.IMAGE]);
      collect(row[C.ID], row[C.REPLY_IMAGE]);
    }
    messageRows_().forEach((row, i) => {
      collect(row[1], row[5]);
      if (row[1] === d.id) children.push(i + 2);
    });
    // Resolve and check file ownership before removing any spreadsheet references.
    const folder = PropertiesService.getScriptProperties().getProperty('IMAGE_FOLDER_ID');
    const files = [];
    for (const id of owned) {
      if (retained.has(id)) continue;
      try {
        const file = DriveApp.getFileById(id),
          parents = file.getParents();
        if (!parents.hasNext() || parents.next().getId() !== folder || parents.hasNext()) throw Error();
        files.push(file);
      } catch (_) {
        fail_('IMAGE', 'تعذر التحقق من مرفق في مجلد التطبيق. راجع الملفات قبل الحذف.');
      }
    }
    const sheet = messagesSheet_();
    for (let i = children.length - 1; i >= 0;) {
      const end = children[i];
      while (i > 0 && children[i - 1] === children[i] - 1) i--;
      sheet.deleteRows(children[i], end - children[i] + 1);
      i--;
    }
    sheet_().deleteRow(record.row);
    SpreadsheetApp.flush();
    rev_();
    let cleanupFailed = 0;
    for (const file of files) {
      try {
        file.setTrashed(true);
      } catch (_) {
        cleanupFailed++;
        Logger.log('Drive cleanup failed: ' + file.getId());
      }
    }
    return ok_({ cleanupFailed });
  });
}
