'use strict';
const API_URL =
  'https://script.google.com/macros/s/AKfycbyNr_wIJaO2k3_YUDigg6DrVT5PzZDwJR3Nzdjg4DBy6mrQJ3UprIpoiUELcFODd8EX/exec';
const ADMIN = document.body.dataset.mode === 'admin',
  $ = (id) => document.getElementById(id),
  el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
const ICONS = {
  chat: '<path d="M21 12a9 9 0 0 1-9 9H3l-2 1 2-6A9 9 0 1 1 21 12Z"/><path d="M7 9h9M7 13h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="m21 3-7 18-4-7-7-4 18-7Z"/><path d="m10 14 11-11"/>',
  back: '<path d="m10 5 7 7-7 7M17 12H3"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z"/>',
  refresh: '<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
  share: '<path d="M14 3h7v7M21 3 9 15M10 5H4v15h15v-6"/>',
  moon: '<path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2M18 18l2 2"/>',
  clip: '<path d="m8 13 7-7a3 3 0 0 1 4 4L9 20a5 5 0 0 1-7-7L13 2M5 15l9-9"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  archive: '<path d="M4 8h16v13H4zM3 3h18v5H3zM9 12h6"/>',
  home: '<path d="m3 10 9-8 9 8M5 9v12h14V9M10 21v-7h4v7"/>',
  logout: '<path d="M10 3H3v18h7M10 12h11m-5-5 5 5-5 5"/>',
  eye: '<path d="M1 12S5 5 12 5s11 7 11 7-4 7-11 7S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/>',
};
function icon(n, key) {
  if (n) n.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[key] || ICONS.chat) + '</svg>';
}
document.querySelectorAll('[data-icon]').forEach((n) => icon(n, n.dataset.icon));
const memory = {},
  volatileKeys = new Set();
function read(k, session = false) {
  if (volatileKeys.has(k)) return memory[k] ?? null;
  try {
    return (session ? sessionStorage : localStorage).getItem('khalil.chat.' + k) || memory[k] || null;
  } catch {
    return memory[k] || null;
  }
}
function write(k, v, session = false) {
  memory[k] = v;
  try {
    (session ? sessionStorage : localStorage).setItem('khalil.chat.' + k, v);
    volatileKeys.delete(k);
    return true;
  } catch {
    volatileKeys.add(k);
    if (/draft|pending/i.test(k))
      status(
        k === 'newDraft' || k === 'pendingNew' ? 'newStatus' : 'composeStatus',
        'تعذر حفظ المسودة على الجهاز. احتفظ بنسخة قبل إغلاق الصفحة.',
        true
      );
    return false;
  }
}
function remove(k, session = false) {
  delete memory[k];
  try {
    (session ? sessionStorage : localStorage).removeItem('khalil.chat.' + k);
    volatileKeys.delete(k);
  } catch {
    volatileKeys.add(k);
  }
}
function parse(k, f, session = false) {
  try {
    return JSON.parse(read(k, session)) || f;
  } catch {
    return f;
  }
}
let vault = parse('owned', {}),
  seen = parse('seen', {}),
  drafts = parse(ADMIN ? 'adminDrafts' : 'drafts', {}, ADMIN),
  pending = parse(ADMIN ? 'adminPending' : 'pending', {}, ADMIN),
  pendingNew = parse('pendingNew', null);
let v4Features = {},
  canHelpful = false;
let ownedCheckBusy = false;
let token = '',
  expiryTimer,
  legacy = false,
  known = false,
  selected = '',
  current = null,
  threads = [],
  messages = [],
  page = 1,
  pages = 1,
  filter = 'all',
  query = '',
  listSeq = 0,
  threadSeq = 0,
  sending = false,
  hasEarlier = false,
  lastFocus = null,
  ticket = '',
  ticketAt = 0,
  ticketPromise;
function status(id, text, error = false) {
  const n = $(id);
  if (n) {
    n.textContent = text;
    n.classList.toggle('error', error);
  }
}
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const h = secret();
  return (
    h.slice(0, 8) +
    '-' +
    h.slice(8, 12) +
    '-4' +
    h.slice(13, 16) +
    '-a' +
    h.slice(17, 20) +
    '-' +
    h.slice(20, 32)
  );
}
function secret() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => n.toString(16).padStart(2, '0')).join('');
}
let device = read('device');
if (!device) {
  device = uuid();
  write('device', device);
}
function theme(t) {
  document.documentElement.dataset.theme = t;
  icon($('themeButton'), t === 'dark' ? 'sun' : 'moon');
}
theme(read('theme') || 'light');
$('themeButton').onclick = () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  theme(t);
  write('theme', t);
};
function viewport() {
  if (window.visualViewport)
    $('app').style.setProperty('--app-height', Math.round(visualViewport.height) + 'px');
}
viewport();
window.visualViewport?.addEventListener('resize', viewport);
window.addEventListener('resize', viewport);
async function request(d) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 35000);
  try {
    const r = await fetch(API_URL, { method: 'POST', body: JSON.stringify(d), signal: controller.signal });
    if (!r.ok) throw Error();
    const data = await r.json();
    if (!data.success) {
      const e = new Error(data.error || 'تعذر إتمام الطلب.');
      e.code = data.code || 'UNSUPPORTED';
      if (e.code === 'AUTH' && ADMIN) {
        resetAdmin();
        status('loginStatus', 'انتهت الجلسة. سجّل الدخول مجددًا.');
      }
      throw e;
    }
    if (!['2.0', '3.0', '4.0'].includes(data.version)) throw Error();
    v4Features = data.features || {};
    for (const id of ['newImage', 'messageImage', 'askImage']) if ($(id)) $(id).multiple = !!v4Features.multiImages;
    return data;
  } catch (e) {
    if (e.code) throw e;
    throw Object.assign(new Error('تعذر الاتصال. تحقق من الإنترنت وأعد المحاولة.'), { code: 'NETWORK' });
  } finally {
    clearTimeout(timer);
  }
}
const creds = (id) => (ADMIN ? { token } : vault[id] ? { secret: vault[id].secret } : {});
const normalized = (n, pub = false) => ({
  ...n,
  count: n.count || (n.reply ? 2 : 1),
  lastRole: n.lastRole || (n.reply ? 'teacher' : 'student'),
  lastText: n.lastText || n.reply || n.note,
  updated: n.updated || n.date,
  isPublic: n.isPublic ?? (pub || (n.consent && n.published)),
});
function saveVault() {
  return !Object.keys(vault).length || write('owned', JSON.stringify(vault));
}
function saveDrafts() {
  write(ADMIN ? 'adminDrafts' : 'drafts', JSON.stringify(drafts), ADMIN);
}
function savePending() {
  write(ADMIN ? 'adminPending' : 'pending', JSON.stringify(pending), ADMIN);
}
function time(d, short = false) {
  const v = new Date(d);
  return isNaN(v)
    ? ''
    : v.toLocaleString(
        'ar-OM',
        short
          ? { timeZone: 'Asia/Muscat', hour: '2-digit', minute: '2-digit' }
          : { timeZone: 'Asia/Muscat', day: 'numeric', month: 'short' }
      );
}
function day(d) {
  const v = new Date(d);
  return isNaN(v)
    ? ''
    : v.toLocaleDateString('ar-OM', {
        timeZone: 'Asia/Muscat',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
}
const initial = (n) =>
  String(n || '؟')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0] || '')
    .join('');
async function listRequest() {
  const args = { page, q: query, filter: filter === 'mine' ? 'all' : filter, ...(ADMIN ? { token } : {}) };
  if (!known || !legacy)
    try {
      const d = await request({ type: 'threads', ...args });
      known = true;
      legacy = false;
      return d;
    } catch (e) {
      if (e.code !== 'UNSUPPORTED') throw e;
      known = true;
      legacy = true;
    }
  return request({ type: ADMIN ? 'adminList' : 'publicList', ...args });
}
function shown() {
  let list = threads.slice();
  if (!ADMIN) {
    for (const [id, v] of Object.entries(vault))
      if (
        v.root &&
        !list.some((n) => n.id === id) &&
        (!query || [v.root.name, v.root.note, v.root.reply].join(' ').includes(query))
      )
        list.push(normalized(v.root));
    if (filter === 'mine') list = list.filter((n) => vault[n.id]);
    if (filter === 'pending') list = list.filter((n) => n.lastRole === 'student');
  }
  return list.sort((a, b) => new Date(b.updated) - new Date(a.updated));
}
function renderList() {
  const box = $('threadList'),
    scroll = box.scrollTop;
  box.replaceChildren();
  const list = shown();
  if (!list.length)
    box.append(
      el(
        'div',
        'readonly',
        filter === 'mine' ? 'أسئلتك المرسلة من هذا المتصفح ستظهر هنا.' : 'لا توجد محادثات تطابق البحث.'
      )
    );
  for (const n of list) {
    const b = el('button', 'thread' + (n.id === selected ? ' active' : '')),
      body = el('div', 'grow'),
      top = el('div', 'thread-top');
    b.type = 'button';
    b.dataset.thread = n.id;
    b.setAttribute('aria-pressed', String(n.id === selected));
    top.append(el('span', 'thread-name', n.name || 'سؤال من متابع'), el('time', '', time(n.updated)));
    body.append(top, el('div', 'thread-text', n.lastText || n.note));
    const row = el('div', 'row');
    row.append(
      el(
        'span',
        'tag' + (n.lastRole === 'student' ? ' pending' : ''),
        n.archived ? 'مؤرشف' : n.lastRole === 'student' ? 'بانتظار رد الأستاذ' : 'ردّ الأستاذ'
      )
    );
    if (vault[n.id] && !ADMIN) row.append(el('span', 'tag', '· سؤالي'));
    if (ADMIN && !n.isPublic) row.append(el('span', 'private-tag', n.consent ? '· غير منشور' : '· خاص'));
    body.append(row);
    b.append(el('div', 'avatar', initial(n.name)), body);
    if (seen[n.id] && new Date(n.updated) > new Date(seen[n.id]) && selected !== n.id)
      b.append(el('span', 'unread'));
    b.onclick = () => openThread(n.id);
    box.append(b);
  }
  if (page < pages) {
    const b = el('button', 'loadmore', 'عرض محادثات أقدم');
    b.onclick = () => {
      page++;
      loadThreads(true);
    };
    box.append(b);
  }
  const refresh = el('button', 'loadmore', 'تحديث المحادثات ↻');
  refresh.onclick = () => {
    page = 1;
    loadThreads();
  };
  box.append(refresh);
  box.scrollTop = scroll;
}
async function loadThreads(append = false) {
  if (ADMIN && !token) return;
  const seq = ++listSeq;
  status('listStatus', 'جارٍ تحميل المحادثات…');
  try {
    const d = await listRequest();
    if (seq !== listSeq || (ADMIN && !token)) return;
    const list = d.data.map((n) => normalized(n, !ADMIN));
    threads = append ? [...threads, ...list.filter((n) => !threads.some((v) => v.id === n.id))] : list;
    page = d.page;
    pages = d.pages;
    for (const n of list) if (vault[n.id]) vault[n.id].root = n;
    saveVault();
    renderList();
    status('listStatus', '');
    if (ADMIN && d.stats) {
      document.dispatchEvent(new CustomEvent('info:stats', { detail: d.stats }));
      $('adminStats').textContent =
        `${d.stats.pending.toLocaleString('ar-OM')} بانتظار الرد · ${d.stats.total.toLocaleString('ar-OM')} محادثة نشطة`;
    }
    if (ADMIN && legacy) {
      status('listStatus', 'لتفعيل ردود السائل حدّث Code.gs إلى الإصدار 3 وانشر إصدارًا جديدًا. ');
      const a = el('a', '', 'الكود الكامل');
      a.href = 'https://github.com/omk811/info/blob/main/Code.gs';
      a.target = '_blank';
      a.rel = 'noopener';
      $('listStatus').append(a);
    }
  } catch (e) {
    if (seq === listSeq) status('listStatus', e.message, true);
  }
}
async function fetchThread(id, before, revision) {
  if (!known) await loadThreads();
  if (!legacy) return request({ type: 'thread', id, revision, ...creds(id), ...(before ? { before } : {}) });
  let n = threads.find((v) => v.id === id) || vault[id]?.root;
  if (!ADMIN && vault[id]) {
    const d = await request({ type: 'track', id, secret: vault[id].secret });
    n = normalized({ ...n, ...d.data, name: n?.name || 'سؤالي' });
  }
  if (!n) throw Object.assign(new Error('حدّث القائمة ثم اختر السؤال مرة أخرى.'), { code: 'NOT_FOUND' });
  const m = [
    {
      id: id + '/question',
      role: 'student',
      text: n.note,
      date: n.date,
      hasImage: n.hasImage,
      which: 'question',
      legacy: true,
    },
  ];
  if (n.reply)
    m.push({
      id: id + '/reply',
      role: 'teacher',
      text: n.reply,
      date: n.updated || n.date,
      hasImage: n.hasReplyImage,
      which: 'reply',
      legacy: true,
    });
  return { data: n, messages: m, hasEarlier: false, canReply: ADMIN };
}
function safeText(text) {
  const div = el('div', 'body-text'),
    s = String(text || ''),
    rx = /https?:\/\/[^\s<>"']+/g;
  let offset = 0,
    m;
  while ((m = rx.exec(s))) {
    div.append(document.createTextNode(s.slice(offset, m.index)));
    const a = el('a', '', m[0]);
    try {
      const u = new URL(m[0]);
      if (!['http:', 'https:'].includes(u.protocol)) throw Error();
      a.href = u.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      div.append(a);
    } catch {
      div.append(document.createTextNode(m[0]));
    }
    offset = rx.lastIndex;
  }
  div.append(document.createTextNode(s.slice(offset)));
  return div;
}
function closeImage() {
  $('imageDialog').hidden = true;
  $('fullImage').removeAttribute('src');
  lastFocus?.focus();
}
function addImage(bubble, m, index = 0) {
  const b = el('button', 'image-load', 'عرض الصورة المرفقة ' + (index + 1)),
    id = selected;
  b.type = 'button';
  bubble.append(b);
  b.onclick = async () => {
    b.disabled = true;
    b.textContent = 'جارٍ تحميل الصورة…';
    try {
      const args =
        legacy || m.legacy ? { type: 'image', which: m.which } : { type: 'messageImage', messageId: m.id };
      const d = await request({ ...args, id, index, ...creds(id) });
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(d.image)) throw Error();
      const img = el('img', 'message-image');
      img.src = d.image;
      img.alt = m.role === 'teacher' ? 'صورة من الأستاذ' : 'صورة من السائل';
      img.tabIndex = 0;
      const show = () => {
        lastFocus = img;
        $('fullImage').src = img.src;
        $('imageDialog').hidden = false;
        $('closeImage').focus();
      };
      img.onclick = show;
      img.onkeydown = (e) => {
        if (!e.isComposing && e.key === 'Enter') show();
      };
      b.replaceWith(img);
    } catch {
      b.disabled = false;
      b.textContent = 'تعذر التحميل. اضغط للمحاولة.';
    }
  };
}
function renderMessages(scroll = true, older = false) {
  const box = $('messages'),
    height = box.scrollHeight,
    top = box.scrollTop;
  box.replaceChildren();
  if (hasEarlier) {
    const b = el('button', 'loadmore', 'عرض الرسائل السابقة');
    b.onclick = loadEarlier;
    box.append(b);
  }
  if (current && !current.isPublic)
    box.append(el('div', 'notice', 'هذه المحادثة غير منشورة، وتظهر لصاحبها وللمعلم فقط.'));
  let prev = '';
  for (const m of messages) {
    const d = day(m.date);
    if (d !== prev) {
      box.append(el('div', 'day', d));
      prev = d;
    }
    const bubble = el('article', 'message ' + m.role + (m.hidden ? ' hidden-message' : ''));
    bubble.dataset.message = m.id;
    bubble.append(
      el(
        'div',
        'speaker',
        m.role === 'teacher' ? 'الأستاذ خليل البلوشي ✓' : 'السائل · ' + (current.name || 'متابع')
      ),
      safeText(m.text)
    );
    if (m.hasImage) for (let i = 0; i < (m.imageCount || 1); i++) addImage(bubble, m, i);
    const meta = el('div', 'message-foot');
    meta.append(el('time', '', m.legacy && m.role === 'teacher' ? 'رد سابق' : time(m.date, true)));
    if ((ADMIN && m.role === 'teacher') || (!ADMIN && vault[selected] && m.role === 'student')) {
      const check = el('span', 'delivered', '✓');
      check.title = 'تم حفظ الرسالة';
      meta.append(check);
    }
    if (ADMIN && !legacy && !m.legacy) {
      const b = el('button', 'moderate', m.hidden ? 'إظهار' : 'إخفاء');
      b.onclick = async () => {
        if (!m.hidden && !confirm('إخفاء هذه الرسالة من المحادثة العامة؟')) return;
        b.disabled = true;
        try {
          await request({ type: 'moderateMessage', token, id: selected, messageId: m.id, hidden: !m.hidden });
          await refreshThread(false);
          loadThreads();
        } catch (e) {
          status('composeStatus', e.message, true);
          b.disabled = false;
        }
      };
      meta.append(b);
    }
    if (!m.hidden) {
      const quote = el('button', 'moderate', 'اقتباس');
      quote.type = 'button';
      quote.onclick = () => {
        if ($('messageForm').hidden || $('messageText').readOnly) return;
        const t = $('messageText');
        t.value = ('«' + m.text.slice(0, 200) + '»\n' + t.value).slice(0, 2000);
        t.dispatchEvent(new Event('input', { bubbles: true }));
        t.focus();
      };
      meta.append(quote);
    }
    if (ADMIN && v4Features.editReply && m.role === 'teacher' && !m.legacy && !legacy) {
      const edit = el('button', 'moderate', 'تعديل');
      edit.type = 'button';
      edit.onclick = async () => {
        const id = selected,
          version = current.version;
        const value = prompt('تعديل الرد', m.text);
        if (value === null || !value.trim() || value === m.text) return;
        try {
          await request({ type: 'editReply', token, id, messageId: m.id, version, message: value });
          if (selected === id) await refreshThread(false);
          loadThreads();
        } catch (e) {
          status('composeStatus', e.message, true);
        }
      };
      meta.append(edit);
    }
    if (m.edited) meta.append(el('span', '', 'معدّل'));
    if (m.pinned) meta.append(el('span', '', 'مثبت'));
    if (m.role === 'teacher' && !m.legacy && !m.hidden) {
      if (ADMIN && v4Features.pinReply) {
        const pin = el('button', 'moderate', m.pinned ? 'إلغاء التثبيت' : 'تثبيت');
        pin.onclick = () => markAnswer('pinReply', m, !m.pinned);
        meta.append(pin);
      }
      if (!ADMIN && canHelpful && v4Features.helpful) {
        const helpful = el('button', 'moderate', m.helpful ? 'تم تسجيل الاستفادة' : 'استفدت من الإجابة');
        helpful.onclick = () => markAnswer('helpful', m, !m.helpful);
        meta.append(helpful);
      }
    }
    bubble.append(meta);
    if (m.hidden) bubble.append(el('div', 'private-tag', 'مخفية عن الزوار'));
    box.append(bubble);
  }
  if (scroll) box.scrollTop = box.scrollHeight;
  else box.scrollTop = older ? box.scrollHeight - height + top : top;
}
function composerState(canReply) {
  if (!current) return;
  const can = canReply && !current.archived;
  $('messageForm').hidden = !can;
  $('readOnly').hidden = can;
  $('composeHint').hidden = !can;
  if (can)
    $('composeHint').textContent = ADMIN
      ? 'ردودك متسلسلة داخل المحادثة · Ctrl + Enter للإرسال'
      : 'ردودك هنا عامة · تُحفظ إمكانية المتابعة على هذا المتصفح';
  else {
    const box = $('readOnly');
    box.replaceChildren();
    box.append(
      document.createTextNode(
        current.archived
          ? 'المحادثة مؤرشفة.'
          : legacy && vault[selected]
            ? 'متابعة الحوار غير متاحة مؤقتًا؛ ستظهر ردود الأستاذ هنا.'
            : 'للقراءة العامة. يستطيع صاحب السؤال متابعة الحوار من الجهاز الذي أرسل منه.'
      )
    );
    if (!ADMIN) {
      const b = el('button', 'btn soft', 'اطرح سؤالًا جديدًا');
      b.onclick = openNew;
      box.append(b);
    }
  }
  const p = pending[selected];
  $('messageText').readOnly = !!p;
  $('attachButton').disabled = !!p;
  $('messageImage').disabled = !!p;
  if (p) {
    $('messageText').value = p.message;
    status('composeStatus', 'لم يتأكد وصول الإرسال السابق؛ اضغط إرسال لإعادة المحاولة دون تكراره.', true);
  }
}
let homeScrollY = 0;
async function openThread(id, setHash = true) {
  if ($('deleteNoteBar')) $('deleteNoteBar').hidden = true;
  if (sending && selected !== id) return;
  if (!ADMIN && !$('app').classList.contains('is-open')) homeScrollY = window.scrollY;
  selected = id;
  current = null;
  messages = [];
  threadSeq++;
  $('app').classList.add('is-open');
  if ($('welcome')) $('welcome').hidden = true;
  $('threadView').hidden = false;
  $('chatName').textContent = 'جارٍ فتح المحادثة…';
  $('chatSubtitle').textContent = '';
  $('messageForm').hidden = true;
  $('readOnly').hidden = true;
  $('messages').replaceChildren();
  status('serviceStatus', '');
  status('composeStatus', '');
  clearImage();
  if (setHash) {
    // إدخال في سجل المتصفح حتى يعيد زر الرجوع/إيماءة الرجوع إلى الرئيسية لا خارج الصفحة
    const target = '#thread=' + id;
    if (location.hash === target) history.replaceState({ thread: id }, '', target);
    else history.pushState({ thread: id }, '', target);
  }
  renderList();
  $('messageText').value = drafts[id] || '';
  sizeInput();
  await refreshThread(true);
  if (!ADMIN && vault[id]) prepareTicket().catch(() => {});
}
let loadedRevision;
async function refreshWindow(id, seq, automatic) {
  const previous = messages;
  const d = await fetchThread(id, undefined, automatic && current ? loadedRevision : undefined);
  if (d.unchanged) return d;
  if (legacy || previous.length <= 40) return d;
  // Re-read expanded pages to reflect moderation and edits as well as additions.
  const first = previous[0].id;
  while (
    seq === threadSeq &&
    d.hasEarlier &&
    d.messages.length &&
    !d.messages.some((m) => m.id === first) &&
    d.messages.length < previous.length + 40
  ) {
    const older = await fetchThread(id, d.messages[0].id);
    const existing = new Set(d.messages.map((m) => m.id));
    const extra = older.messages.filter((m) => !existing.has(m.id));
    if (!extra.length) break;
    d.messages = extra.concat(d.messages);
    d.hasEarlier = older.hasEarlier;
  }
  return d;
}
async function refreshThread(scroll = false, automatic = false) {
  if (!selected || (ADMIN && !token)) return;
  const id = selected,
    seq = ++threadSeq;
  $('refreshButton').disabled = true;
  try {
    const d = await refreshWindow(id, seq, automatic);
    if (d.unchanged || seq !== threadSeq || id !== selected || (ADMIN && !token)) return;
    loadedRevision = d.revision;
    const unchanged =
      JSON.stringify(messages) === JSON.stringify(d.messages) && current?.isPublic === d.data.isPublic;
    current = normalized(d.data, !ADMIN && !vault[id]);
    messages = d.messages;
    canHelpful = !!d.canHelpful;
    hasEarlier = d.hasEarlier;
    showPinned(d.pinned || []);
    seen[id] = current.updated || new Date().toISOString();
    write('seen', JSON.stringify(seen));
    if (vault[id]) {
      vault[id].root = current;
      saveVault();
    }
    const index = threads.findIndex((n) => n.id === id);
    if (index >= 0) threads[index] = current;
    else if (current.isPublic || ADMIN) threads.unshift(current);
    $('chatName').textContent = current.name || 'سؤالي';
    $('chatAvatar').textContent = initial(current.name);
    $('chatSubtitle').textContent = current.archived
      ? 'محادثة مؤرشفة'
      : !current.isPublic
        ? 'محادثة غير منشورة'
        : current.lastRole === 'student'
          ? 'بانتظار رد الأستاذ · محادثة عامة'
          : 'محادثة عامة · ' + (d.totalMessages || messages.length).toLocaleString('ar-OM') + ' رسائل';
    $('shareButton').hidden = !current.isPublic;
    $('archiveButton').hidden = !ADMIN;
    if (ADMIN && $('deleteNoteBar')) {
      $('deleteNoteBar').hidden = false;
      $('deleteNoteButton').disabled = !v4Features.deleteThread;
      $('deleteNoteHint').textContent = v4Features.deleteThread ? '' : 'يتطلب تحديث خادم Apps Script';
    }
    $('archiveButton').title = current.archived ? 'استعادة المحادثة' : 'أرشفة المحادثة';
    if ($('publishButton'))
      $('publishButton').hidden =
        !ADMIN || legacy || current.isPublic || !current.consent || current.archived || !current.reply;
    if (!unchanged || scroll) renderMessages(scroll);
    composerState(d.canReply);
    maybeShowNotify();
    renderList();
    status('serviceStatus', '');
  } catch (e) {
    if (seq === threadSeq && id === selected) {
      status('serviceStatus', e.message, true);
      if (!current) $('chatName').textContent = 'تعذر فتح المحادثة';
    }
  } finally {
    if (seq === threadSeq) $('refreshButton').disabled = false;
  }
}
async function loadEarlier() {
  if (!messages.length || legacy) return;
  const id = selected,
    seq = threadSeq;
  try {
    const d = await fetchThread(id, messages[0].id);
    if (id !== selected || seq !== threadSeq) return;
    threadSeq++;
    $('refreshButton').disabled = false;
    messages = [...d.messages.filter((m) => !messages.some((v) => v.id === m.id)), ...messages];
    hasEarlier = d.hasEarlier;
    renderMessages(false, true);
  } catch (e) {
    status('serviceStatus', e.message, true);
  }
}
function back() {
  if (sending) return;
  if ($('deleteNoteBar')) $('deleteNoteBar').hidden = true;
  selected = '';
  current = null;
  threadSeq++;
  $('app').classList.remove('is-open');
  history.replaceState(null, '', location.pathname + location.search);
  $('threadView').hidden = true;
  if ($('welcome')) $('welcome').hidden = false;
  if ($('notifyCard')) $('notifyCard').hidden = true;
  $('messages').replaceChildren();
  clearImage();
  renderList();
  if (!ADMIN) window.scrollTo(0, homeScrollY);
}
$('backButton').onclick = back;
$('refreshButton').onclick = () => refreshThread(false);
window.onhashchange = () => {
  const id = location.hash.match(/[a-f0-9-]{36}/)?.[0];
  if (id && id !== selected) openThread(id, false);
  else if (!id) back();
};
$('search').oninput = (() => {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      query = $('search').value.trim();
      page = 1;
      loadThreads();
    }, 300);
  };
})();
document.querySelectorAll('[data-filter]').forEach(
  (b) =>
    (b.onclick = () => {
      filter = b.dataset.filter;
      page = 1;
      document.querySelectorAll('[data-filter]').forEach((n) => n.classList.toggle('active', n === b));
      loadThreads();
    })
);
$('shareButton').onclick = async () => {
  const url = location.origin + location.pathname.replace('admin.html', 'index.html') + '#thread=' + selected;
  try {
    await navigator.clipboard.writeText(url);
    status('serviceStatus', 'تم نسخ رابط السؤال.');
  } catch {
    status('serviceStatus', 'رابط السؤال: ' + url);
  }
};
$('archiveButton').onclick = async () => {
  if (!current || sending) return;
  const restore = current.archived;
  if (
    !confirm(
      restore ? 'استعادة المحادثة؟ تبقى الرسائل القديمة الخاصة خاصة.' : 'أرشفة المحادثة وإخفاؤها من الزوار؟'
    )
  )
    return;
  try {
    await request({ type: restore ? 'restore' : 'archive', token, id: current.id, version: current.version });
    await loadThreads();
    back();
  } catch (e) {
    status('serviceStatus', e.message, true);
  }
};
async function prepareTicket() {
  if (ADMIN) return;
  if (ticket && Date.now() - ticketAt < 500000) return;
  if (ticketPromise) return ticketPromise;
  ticketPromise = (async () => {
    const d = await request({ type: 'challenge', device });
    ticket = d.ticket;
    ticketAt = Date.now();
  })().finally(() => (ticketPromise = null));
  return ticketPromise;
}
async function ticketData() {
  await prepareTicket();
  const remaining = 1300 - (Date.now() - ticketAt);
  if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
  return { ticket, device };
}
function sizeInput() {
  $('messageText').style.height = 'auto';
  $('messageText').style.height = Math.min(128, $('messageText').scrollHeight) + 'px';
}
$('messageText').oninput = () => {
  if (selected) {
    drafts[selected] = $('messageText').value;
    saveDrafts();
  }
  sizeInput();
};
$('messageText').onkeydown = (e) => {
  if (
    !e.isComposing &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    (e.ctrlKey || (!matchMedia('(max-width:760px)').matches && !matchMedia('(pointer:coarse)').matches))
  ) {
    e.preventDefault();
    $('messageForm').requestSubmit();
  }
};
function clearImage() {
  $('messageImage').value = '';
  previewFiles('messageImage');
}
const previewUrls = new Map();
function previewFiles(id) {
  const input = $(id),
    question = id === 'newImage' || id === 'askImage',
    box = $(id === 'askImage' ? 'askFiles' : question ? 'newFileName' : 'selectedName');
  (previewUrls.get(id) || []).forEach((url) => URL.revokeObjectURL(url));
  const urls = [];
  previewUrls.set(id, urls);
  box.replaceChildren();
  const files = Array.from(input.files);
  $(id === 'askImage' ? 'clearAskImage' : question ? 'clearNewImage' : 'selectedImage').hidden = !files.length;
  if (files.length > 3) {
    box.textContent = 'اختر ثلاث صور كحد أقصى.';
    return;
  }
  files.forEach((file, index) => {
    const button = el('button', 'file-preview');
    button.type = 'button';
    button.setAttribute('aria-label', 'إزالة ' + file.name);
    if (file.size <= 10 * 1024 * 1024 && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      const img = el('img');
      img.alt = file.name;
      img.src = URL.createObjectURL(file);
      urls.push(img.src);
      button.append(img);
    } else button.append(document.createTextNode(file.name));
    button.append(document.createTextNode(' ×'));
    button.onclick = () => {
      if (input.disabled) return;
      const keep = new DataTransfer();
      files.forEach((f, i) => {
        if (i !== index) keep.items.add(f);
      });
      input.files = keep.files;
      previewFiles(id);
    };
    box.append(button);
  });
}
$('attachButton').onclick = () => $('messageImage').click();
$('removeImage').onclick = clearImage;
$('messageImage').onchange = () => previewFiles('messageImage');
$('messageForm').onsubmit = async (e) => {
  e.preventDefault();
  if (sending || !current) return;
  const id = selected;
  if (!ADMIN && !vault[id]) return;
  const text = $('messageText').value.trim();
  if (!text) {
    status('composeStatus', 'اكتب ردك قبل الإرسال.', true);
    return;
  }
  sending = true;
  $('sendButton').disabled = true;
  status('composeStatus', 'جارٍ الإرسال…');
  try {
    if (!pending[id]) {
      pending[id] = { requestId: uuid(), message: text, ...(await attachmentPayload($('messageImage'))) };
      savePending();
    }
    const p = pending[id];
    if (legacy || (!current.chat && !current.reply && ADMIN)) {
      await request({
        type: 'reply',
        token,
        id,
        row: current.row,
        version: current.version,
        reply: p.message,
        image: p.image,
        replyImage: p.image,
        published: !!current.consent,
        publishImages: !!current.consent,
      });
    } else {
      const ticketArgs = ADMIN ? {} : await ticketData();
      await request({ type: 'message', id, ...p, ...creds(id), ...ticketArgs });
    }
    delete pending[id];
    savePending();
    delete drafts[id];
    saveDrafts();
    ticket = '';
    $('messageText').value = '';
    sizeInput();
    clearImage();
    status('composeStatus', '');
    await refreshThread(true);
    loadThreads();
    if (!ADMIN) prepareTicket().catch(() => {});
  } catch (err) {
    if (err.code === 'TICKET') ticket = '';
    status(
      'composeStatus',
      err.message + (pending[id] ? ' اضغط إرسال لإعادة المحاولة بالرسالة نفسها.' : ''),
      true
    );
    if (['VALIDATION', 'IMAGE', 'CONSENT', 'ARCHIVED', 'CHAT'].includes(err.code)) {
      delete pending[id];
      savePending();
    }
    if (err.code === 'ARCHIVED' && current) current.archived = true;
    composerState(true);
  } finally {
    sending = false;
    $('sendButton').disabled = false;
  }
};
async function compressImage(file, limit = 400 * 1024) {
  if (!file) return '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw Object.assign(new Error('اختر صورة JPEG أو PNG أو WebP أصغر من 10 ميجابايت.'), { code: 'IMAGE' });
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(Object.assign(new Error('تعذر قراءة الصورة.'), { code: 'IMAGE' }));
      i.src = url;
    });
    if (img.width * img.height > 50000000)
      throw Object.assign(new Error('أبعاد الصورة كبيرة جدًا.'), { code: 'IMAGE' });
    for (let side = 2200; side > 550; side = Math.floor(side * 0.8)) {
      const ratio = Math.min(1, side / Math.max(img.width, img.height)),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * ratio));
      c.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.92, 0.84, 0.76, 0.65]) {
        const data = c.toDataURL('image/jpeg', q);
        if (data.length * 0.75 < limit) return data;
      }
    }
    throw Object.assign(new Error('تعذر ضغط الصورة. اختر صورة أصغر.'), { code: 'IMAGE' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
function freezeNew(frozen) {
  if ($('newCategory')) $('newCategory').disabled = frozen;
  for (const id of ['newName', 'newText', 'askName', 'askText']) if ($(id)) $(id).readOnly = frozen;
  for (const id of ['newAttach', 'newImage', 'clearNewImage', 'askAttach', 'askImage', 'clearAskImage'])
    if ($(id)) $(id).disabled = frozen;
  document.querySelectorAll('#askCategories .chip, .chip.template').forEach((n) => (n.disabled = frozen));
}
const dialogOpen = () => !!($('newDialog') && !$('newDialog').hidden);
function openNew() {
  if (ADMIN) return;
  if ($('askForm')) {
    if (selected) back();
    $('askText').focus({ preventScroll: false });
    $('askText').scrollIntoView({ behavior: 'smooth', block: 'center' });
    prepareTicket().catch((e) => status('askStatus', e.message, true));
    return;
  }
  lastFocus = document.activeElement;
  const saved = parse('newDraft', {});
  $('newName').value = pendingNew?.name || saved.name || read('firstName') || '';
  $('newText').value = pendingNew?.note || saved.note || '';
  if ($('newCategory')) $('newCategory').value = pendingNew?.category || saved.category || 'عام';
  freezeNew(!!pendingNew);
  $('newTitle').textContent = pendingNew ? 'إكمال إرسال سؤالك' : 'سؤال جديد';
  $('submitQuestion').textContent = pendingNew ? 'إعادة الإرسال دون تكرار' : 'إرسال السؤال';
  $('newDialog').hidden = false;
  $('newName').focus();
  status('newStatus', pendingNew ? 'لم يتأكد وصول الإرسال السابق؛ سنستخدم المحاولة نفسها.' : '');
  prepareTicket().catch((e) => status('newStatus', e.message, true));
}
function closeNew() {
  if ($('newDialog')) $('newDialog').hidden = true;
  lastFocus?.focus();
}
$('newQuestion')?.addEventListener('click', openNew);
$('welcomeNew')?.addEventListener('click', openNew);
if ($('closeNew')) $('closeNew').onclick = closeNew;
if ($('newAttach')) $('newAttach').onclick = () => $('newImage').click();
if ($('newImage')) $('newImage').onchange = () => previewFiles('newImage');
if ($('clearNewImage'))
  $('clearNewImage').onclick = () => {
    $('newImage').value = '';
    previewFiles('newImage');
  };
if ($('newForm'))
  $('newForm').oninput = () => {
  write(
    'newDraft',
    JSON.stringify({
      name: $('newName').value,
      note: $('newText').value,
      category: $('newCategory')?.value || 'عام',
    })
  );
    $('newCounter').textContent = $('newText').value.length.toLocaleString('ar-OM') + ' / ٢٠٠٠';
  };
if ($('newForm'))
  $('newForm').onsubmit = async (e) => {
  e.preventDefault();
  if ($('submitQuestion').disabled) return;
  $('submitQuestion').disabled = true;
  status('newStatus', 'جارٍ إرسال السؤال…');
  try {
    if (!known) await loadThreads();
    if (!pendingNew) {
      pendingNew = {
        requestId: uuid(),
        secret: secret(),
        name: $('newName').value.trim(),
        note: $('newText').value.trim(),
        ...(await attachmentPayload($('newImage'))),
        category: $('newCategory')?.value || 'عام',
        consent: true,
        website: $('website').value,
      };
      write('pendingNew', JSON.stringify(pendingNew));
    }
    const p = pendingNew,
      args = await ticketData();
    const d = await request({ type: legacy ? 'add' : 'newThread', ...p, ...args });
    const root = normalized({
      id: d.id,
      name: p.name,
      note: p.note,
      category: p.category,
      reply: '',
      date: new Date().toISOString(),
      updated: new Date().toISOString(),
      hasImage: !!p.image || !!p.images?.length,
      chat: !legacy,
      isPublic: !legacy,
      lastRole: 'student',
      count: 1,
    });
    vault[d.id] = { secret: p.secret, root };
    const durable = saveVault();
    write('firstName', p.name);
    pendingNew = null;
    remove('pendingNew');
    remove('newDraft');
    ticket = '';
    $('newImage').value = '';
    previewFiles('newImage');
    $('newText').value = '';
    closeNew();
    page = 1;
    await loadThreads();
    await openThread(d.id);
    status(
      'composeStatus',
      durable
        ? 'يمكنك متابعة سؤالك من هنا دون أي كود.'
        : 'وصل سؤالك؛ تعذر حفظ صلاحية الرد بعد إغلاق هذا المتصفح.'
    );
  } catch (err) {
    status('newStatus', err.message + (pendingNew ? ' أعد الإرسال دون تعديل؛ لن تتكرر الرسالة.' : ''), true);
    if (err.code === 'TICKET') ticket = '';
    if (['VALIDATION', 'IMAGE'].includes(err.code)) {
      pendingNew = null;
      remove('pendingNew');
    }
    freezeNew(!!pendingNew);
  } finally {
    $('submitQuestion').disabled = false;
  }
};

// ===== «اسأل في عشر ثوانٍ»: مربع السؤال أولًا في الواجهة العامة =====
let askCategory = 'عام';
function setAskCategory(value) {
  askCategory = value || 'عام';
  document.querySelectorAll('#askCategories .chip').forEach((n) => {
    const active = n.dataset.category === askCategory;
    n.classList.toggle('active', active);
    n.setAttribute('aria-pressed', String(active));
  });
}
function saveAskDraft() {
  if (!$('askForm') || pendingNew) return;
  write(
    'newDraft',
    JSON.stringify({ name: $('askName').value, note: $('askText').value, category: askCategory })
  );
}
const SIMILAR_STOP = new Set([
  'لم', 'أفهم', 'ما', 'معنى', 'إعراب', 'كيف', 'أكتب', 'في', 'من', 'إلى', 'على', 'أن', 'إن',
  'هذا', 'هذه', 'هو', 'هي', 'عند', 'بعد', 'قبل', 'بين', 'غير', 'كل', 'أي', 'درس', 'سؤال',
]);
function similarQuestions() {
  const box = $('similarBox'),
    list = $('similarList');
  if (!box) return;
  const words = [
    ...new Set(
      $('askText').value
        .replace(/[ً-ٰٟ]/g, '')
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 3 && !SIMILAR_STOP.has(w))
    ),
  ];
  if (!words.length) {
    box.hidden = true;
    return;
  }
  const scored = shown()
    .filter((n) => n.lastRole === 'teacher' && n.isPublic)
    .map((n) => {
      const hay = [n.note, n.lastText, n.category].join(' ');
      return { n, score: words.filter((w) => hay.includes(w)).length };
    })
    .filter((x) => x.score >= Math.min(2, words.length))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  list.replaceChildren();
  for (const { n } of scored) {
    const b = el('button');
    b.type = 'button';
    b.append(document.createTextNode(String(n.note || '').slice(0, 140)));
    const meta = el('span', 'similar-meta', ' · ' + (n.category || 'عام') + ' · أجاب الأستاذ');
    b.append(meta);
    b.onclick = () => openThread(n.id);
    list.append(b);
  }
  box.hidden = !scored.length;
}
function maybeShowNotify() {
  const card = $('notifyCard');
  if (!card || ADMIN) return;
  const owned = selected && vault[selected];
  card.hidden = !(
    owned &&
    v4Features.emailNotify &&
    !owned.notify &&
    current &&
    !current.archived
  );
  if (!card.hidden) status('notifyStatus', '');
}
if ($('askForm')) {
  const saved = parse('newDraft', {});
  $('askName').value = pendingNew?.name || saved.name || read('firstName') || '';
  if ($('askName').value) {
    $('askName').hidden = false;
    $('askNameToggle').setAttribute('aria-expanded', 'true');
    $('askNameToggle').textContent = 'اسمك الأول';
  }
  $('askText').value = pendingNew?.note || saved.note || '';
  setAskCategory(pendingNew?.category || saved.category || 'عام');
  $('askCounter').textContent = $('askText').value.length.toLocaleString('ar-OM') + ' / ٢٠٠٠';
  freezeNew(!!pendingNew);
  if (pendingNew) {
    $('askSend').textContent = 'إعادة الإرسال دون تكرار';
    status('askStatus', 'لم يتأكد وصول الإرسال السابق؛ سنستخدم المحاولة نفسها.', true);
  }
  prepareTicket().catch(() => {});
  document.querySelectorAll('.chip.template').forEach(
    (n) =>
      (n.onclick = () => {
        const text = $('askText');
        if (!text.value.trim()) text.value = n.dataset.template;
        else if (!text.value.startsWith(n.dataset.template.trim()))
          text.value = n.dataset.template + text.value;
        text.focus();
        text.setSelectionRange(text.value.length, text.value.length);
        text.dispatchEvent(new Event('input'));
      })
  );
  document.querySelectorAll('#askCategories .chip').forEach(
    (n) =>
      (n.onclick = () => {
        setAskCategory(n.dataset.category);
        saveAskDraft();
      })
  );
  $('askNameToggle').onclick = () => {
    const show = $('askName').hidden;
    $('askName').hidden = !show;
    $('askNameToggle').setAttribute('aria-expanded', String(show));
    $('askNameToggle').textContent = show ? 'اسمك الأول' : 'أضف اسمك الأول (اختياري)';
    if (show) $('askName').focus();
  };
  $('askAttach').onclick = () => $('askImage').click();
  $('askImage').onchange = () => previewFiles('askImage');
  $('clearAskImage').onclick = () => {
    $('askImage').value = '';
    previewFiles('askImage');
  };
  let similarTimer;
  $('askForm').oninput = () => {
    $('askCounter').textContent = $('askText').value.length.toLocaleString('ar-OM') + ' / ٢٠٠٠';
    saveAskDraft();
    clearTimeout(similarTimer);
    similarTimer = setTimeout(similarQuestions, 350);
  };
  $('askForm').onsubmit = async (e) => {
    e.preventDefault();
    if ($('askSend').disabled) return;
    if (!pendingNew && !$('askText').value.trim()) {
      status('askStatus', 'اكتب سؤالك أولًا يا بطل.', true);
      $('askText').focus();
      return;
    }
    $('askSend').disabled = true;
    status('askStatus', 'جارٍ إرسال السؤال…');
    try {
      if (!known) await loadThreads();
      if (!pendingNew) {
        pendingNew = {
          requestId: uuid(),
          secret: secret(),
          name: $('askName').value.trim() || read('firstName') || 'طالب',
          note: $('askText').value.trim(),
          ...(await attachmentPayload($('askImage'))),
          category: askCategory,
          consent: true,
          website: $('website').value,
        };
        write('pendingNew', JSON.stringify(pendingNew));
      }
      const p = pendingNew,
        args = await ticketData();
      const d = await request({ type: legacy ? 'add' : 'newThread', ...p, ...args });
      const root = normalized({
        id: d.id,
        name: p.name,
        note: p.note,
        category: p.category,
        reply: '',
        date: new Date().toISOString(),
        updated: new Date().toISOString(),
        hasImage: !!p.image || !!p.images?.length,
        chat: !legacy,
        isPublic: !legacy,
        lastRole: 'student',
        count: 1,
      });
      vault[d.id] = { secret: p.secret, root };
      const durable = saveVault();
      if ($('askName').value.trim()) write('firstName', $('askName').value.trim());
      pendingNew = null;
      remove('pendingNew');
      remove('newDraft');
      ticket = '';
      $('askImage').value = '';
      previewFiles('askImage');
      $('askText').value = '';
      $('askCounter').textContent = '٠ / ٢٠٠٠';
      $('similarBox').hidden = true;
      freezeNew(false);
      $('askSend').textContent = 'إرسال السؤال';
      status('askStatus', '');
      page = 1;
      await loadThreads();
      await openThread(d.id);
      status(
        'composeStatus',
        durable
          ? 'وصل سؤالك. يمكنك متابعته من هنا دون أي كود.'
          : 'وصل سؤالك؛ تعذر حفظ صلاحية الرد بعد إغلاق هذا المتصفح.'
      );
      maybeShowNotify();
    } catch (err) {
      status(
        'askStatus',
        err.message + (pendingNew ? ' أعد الإرسال دون تعديل؛ لن تتكرر الرسالة.' : ''),
        true
      );
      if (err.code === 'TICKET') ticket = '';
      if (['VALIDATION', 'IMAGE'].includes(err.code)) {
        pendingNew = null;
        remove('pendingNew');
        $('askSend').textContent = 'إرسال السؤال';
      }
      freezeNew(!!pendingNew);
    } finally {
      $('askSend').disabled = false;
    }
  };
}
if ($('notifyForm')) {
  $('notifyDismiss').onclick = () => {
    if (selected && vault[selected]) {
      vault[selected].notify = 'dismissed';
      saveVault();
    }
    $('notifyCard').hidden = true;
  };
  $('notifyForm').onsubmit = async (e) => {
    e.preventDefault();
    const id = selected,
      email = $('notifyEmail').value.trim();
    if (!id || !vault[id]) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      status('notifyStatus', 'اكتب بريدًا إلكترونيًا صحيحًا.', true);
      $('notifyEmail').focus();
      return;
    }
    $('notifySend').disabled = true;
    status('notifyStatus', 'جارٍ الحفظ…');
    try {
      await request({ type: 'notifyEmail', id, secret: vault[id].secret, email, device });
      vault[id].notify = 'done';
      saveVault();
      $('notifyEmail').value = '';
      status('notifyStatus', 'تم. سننبّهك بالبريد عند رد الأستاذ، وبريدك لا يظهر لأحد.');
      setTimeout(() => {
        if (selected === id) $('notifyCard').hidden = true;
      }, 3500);
    } catch (err) {
      status(
        'notifyStatus',
        err.code === 'UNSUPPORTED'
          ? 'تنبيه البريد يبدأ بعد تحديث خادم الأستاذ؛ تابع سؤالك من هذا الجهاز.'
          : err.message,
        true
      );
    } finally {
      $('notifySend').disabled = false;
    }
  };
}

function resetAdmin() {
  token = '';
  clearImage();
  $('messageText').value = '';
  $('fullImage').removeAttribute('src');
  $('imageDialog').hidden = true;
  showPinned([]);
  clearTimeout(expiryTimer);
  listSeq++;
  threadSeq++;
  threads = [];
  current = null;
  selected = '';
  messages = [];
  $('threadList').replaceChildren();
  $('messages').replaceChildren();
  $('app').classList.remove('is-open');
  $('threadView').hidden = true;
  $('welcome').hidden = false;
  $('loginGate').hidden = false;
  $('password').value = '';
  $('password').focus();
}
if ($('showPassword')) $('showPassword').onclick = () => {
  $('password').type = $('password').type === 'password' ? 'text' : 'password';
};
if ($('loginForm')) $('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  if ($('loginButton').disabled) return;
  $('loginButton').disabled = true;
  status('loginStatus', 'جارٍ التحقق…');
  try {
    const d = await request({ type: 'login', password: $('password').value });
    token = d.token;
    $('password').value = '';
    $('password').type = 'password';
    $('loginGate').hidden = true;
    expiryTimer = setTimeout(
      () => {
        resetAdmin();
        status('loginStatus', 'انتهت جلسة الإدارة؛ مسوداتك محفوظة في التبويب.');
      },
      Math.max(0, d.expires - Date.now())
    );
    await loadThreads();
    const id = location.hash.match(/[a-f0-9-]{36}/)?.[0];
    if (id) openThread(id, false);
  } catch (err) {
    status('loginStatus', err.message, true);
  } finally {
    $('loginButton').disabled = false;
  }
};
$('logoutButton')?.addEventListener('click', async () => {
  if (
    (Object.keys(drafts).length || Object.keys(pending).length) &&
    !confirm('تسجيل الخروج سيمسح مسودات هذا التبويب. هل تتابع؟')
  )
    return;
  try {
    await request({ type: 'logout', token });
    drafts = {};
    pending = {};
    remove('adminDrafts', true);
    remove('adminPending', true);
    resetAdmin();
    status('loginStatus', 'تم تسجيل الخروج.');
  } catch (e) {
    status('listStatus', e.message, true);
  }
});
$('closeImage').onclick = closeImage;
document.addEventListener('keydown', (e) => {
  const overlay = !$('imageDialog').hidden
    ? $('imageDialog')
    : dialogOpen()
      ? $('newDialog')
      : $('loginGate') && !$('loginGate').hidden
        ? $('loginGate')
        : null;
  if (e.key === 'Escape') {
    if (!$('imageDialog').hidden) closeImage();
    else if (dialogOpen()) closeNew();
  }
  if (e.key === 'Tab' && overlay) {
    const nodes = [
      ...overlay.querySelectorAll('button:not(:disabled),a,input:not([hidden]),textarea'),
    ].filter((n) => n.getClientRects().length);
    const first = nodes[0],
      last = nodes[nodes.length - 1];
    if (!nodes.length) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
setInterval(() => {
  if (
    navigator.onLine &&
    !document.hidden &&
    selected &&
    !sending &&
    !dialogOpen() &&
    (!ADMIN || token) &&
    $('messages').scrollTop + $('messages').clientHeight >= $('messages').scrollHeight - 100
  )
    refreshThread(false, true);
}, 60000);
window.addEventListener('beforeunload', (e) => {
  if (ADMIN && Object.keys(drafts).some((k) => drafts[k]?.trim())) {
    e.preventDefault();
    e.returnValue = '';
  }
});
if (!ADMIN) {
  window.addEventListener('storage', (event) => {
    if (event.key === 'khalil.chat.owned' && event.newValue === null) {
      vault = {};
      pending = {};
      drafts = {};
      pendingNew = null;
      location.reload();
    }
  });
  const forget = el('button', 'btn soft', 'مسح بياناتي من الجهاز');
  forget.type = 'button';
  forget.onclick = () => {
    if (sending || dialogOpen()) return;
    if (
      !confirm(
        'ستفقد صلاحية الرد على أسئلتك من هذا المتصفح وجميع المسودات المحلية. ستبقى الأسئلة المنشورة على الخادم. هل تتابع؟'
      )
    )
      return;
    try {
      for (const key of ['owned', 'pendingNew', 'pending', 'drafts', 'newDraft', 'firstName', 'seen'])
        localStorage.removeItem('khalil.chat.' + key);
      vault = {};
      pending = {};
      drafts = {};
      pendingNew = null;
      seen = {};
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    } catch {
      status('listStatus', 'تعذر مسح بيانات الجهاز. راجع إعدادات المتصفح.', true);
    }
  };
  document.addEventListener('DOMContentLoaded', () =>
    document.querySelector('.upgrade-tools')?.append(forget)
  );
}
if (ADMIN) resetAdmin();
else
  loadThreads().then(() => {
    const id = location.hash.match(/[a-f0-9-]{36}/)?.[0];
    if (id) openThread(id, false);
  });

$('publishButton').onclick = async () => {
  if (!current || !confirm('نشر هذا السؤال الذي وافق صاحبه على النشر، دون كشف اسمه القديم؟')) return;
  try {
    await request({ type: 'publishThread', token, id: selected, version: current.version });
    await refreshThread(false);
    loadThreads();
  } catch (e) {
    status('serviceStatus', e.message, true);
  }
};

async function attachmentPayload(input) {
  const files = Array.from(input.files || []);
  if (
    files.length > 1 &&
    input.id === 'messageImage' &&
    ADMIN &&
    (legacy || (!current.chat && !current.reply))
  )
    throw Object.assign(new Error('يدعم الرد الأول على سؤال قديم صورة واحدة فقط.'), { code: 'IMAGE' });
  if (files.length > 3 || (!v4Features.multiImages && files.length > 1))
    throw Object.assign(new Error('اختر ثلاث صور كحد أقصى حسب دعم الخادم.'), { code: 'IMAGE' });
  if (files.length <= 1) return { image: await compressImage(files[0]) };
  const images = [];
  for (const file of files) images.push(await compressImage(file, Math.floor((400 * 1024) / files.length)));
  return { images };
}
async function markAnswer(type, m, value) {
  const id = selected;
  try {
    await request({ type, id, messageId: m.id, value, ...creds(id) });
    if (id === selected) await refreshThread(false);
  } catch (e) {
    status('composeStatus', e.message, true);
  }
}
function showPinned(items) {
  let bar = $('pinnedAnswers');
  if (!bar) {
    bar = el('div', 'notice');
    bar.id = 'pinnedAnswers';
    $('messages').before(bar);
  }
  bar.replaceChildren();
  bar.hidden = !items.length;
  for (const item of items) {
    const line = el('div', '', 'إجابة مثبتة: ' + String(item.text || '').slice(0, 180));
    bar.append(line);
  }
}

// Foreground notification only: no sensitive data in push or service worker.
let nextBatch = 0;
async function checkOwnedReplies() {
  if (ADMIN || ownedCheckBusy || document.hidden || !navigator.onLine || sending || dialogOpen())
    return;
  ownedCheckBusy = true;
  try {
    const ids = Object.keys(vault).filter((id) => id !== selected);
    if (!ids.length) return;
    const size = v4Features.ownedUpdates ? 50 : 10;
    if (nextBatch >= ids.length) nextBatch = 0;
    const batch = ids.slice(nextBatch, nextBatch + size);
    nextBatch = (nextBatch + size) % ids.length;
    const updates = [];
    if (v4Features.ownedUpdates) {
      const items = batch.map((id) => ({ id, secret: vault[id].secret }));
      updates.push(...(await request({ type: 'ownedUpdates', items })).data);
    } else {
      for (const id of batch) {
        try {
          updates.push((await fetchThread(id)).data);
        } catch {
          continue;
        }
      }
    }
    for (const data of updates) {
      const id = data.id,
        previous = vault[id]?.root,
        next = normalized(data);
      if (!vault[id] || selected === id || new Date(next.updated) < new Date(previous?.updated)) continue;
      vault[id].root = next;
      if (next.lastRole === 'teacher' && previous && next.updated !== previous.updated) {
        const banner = $('replyNotice') || el('div', 'notice');
        banner.id = 'replyNotice';
        banner.setAttribute('role', 'status');
        banner.replaceChildren(document.createTextNode('وصل رد جديد من الأستاذ. '));
        const b = el('button', 'btn soft', 'عرض الرد');
        b.onclick = () => {
          banner.remove();
          openThread(id);
        };
        banner.append(b);
        $('threadList').before(banner);
      }
      const i = threads.findIndex((t) => t.id === id);
      if (i >= 0) threads[i] = next;
    }
    saveVault();
    renderList();
  } catch {
    /* Retry on the next foreground check. */
  } finally {
    ownedCheckBusy = false;
  }
}
setInterval(checkOwnedReplies, 120000);

if (ADMIN && $('deleteNoteButton'))
  $('deleteNoteButton').onclick = async () => {
    if (!current || sending || !v4Features.deleteThread) return;
    const id = current.id,
      version = current.version;
    if (!confirm('حذف هذه الملاحظة وجميع ردودها نهائيًا؟ لا يمكن استعادتها من الأرشيف.')) return;
    const button = $('deleteNoteButton');
    button.disabled = true;
    try {
      const result = await request({ type: 'deleteThread', token, id, version });
      threads = threads.filter((n) => n.id !== id);
      delete drafts[id];
      delete pending[id];
      saveDrafts();
      savePending();
      if (selected === id) back();
      await loadThreads();
      status(
        'listStatus',
        result.cleanupFailed
          ? 'حُذفت المحادثة وتعذر نقل بعض المرفقات إلى المهملات. راجع سجل الخادم.'
          : 'تم حذف الملاحظة.',
        !!result.cleanupFailed
      );
    } catch (e) {
      status('serviceStatus', e.message, true);
    } finally {
      button.disabled = !v4Features.deleteThread;
    }
  };
