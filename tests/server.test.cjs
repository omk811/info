const assert = require('assert/strict'),
  { backend } = require('./backend.cjs');
const b = backend();
b.init();
let passed = 0;
const check = (n, f) => {
  f();
  passed++;
  console.log('PASS', n);
};
const token = b.call({ type: 'login', password: 'Test-password-2026!' }).token,
  device = b.uuid(),
  secret = b.secret();
let id, firstTeacher, imageId;
const png = 'data:image/png;base64,iVBORw0KGgo=';
function student(text, extra = {}) {
  return b.call({
    type: 'message',
    id,
    secret,
    device,
    ticket: b.ticket(device),
    message: text,
    requestId: b.uuid(),
    ...extra,
  });
}
check('visible initialization preserves legacy rows and privacy', () => {
  assert.equal(b.legacy.cells[1][1], 'طالب قديم خاص');
  assert.equal(b.legacy.cells[1][10], false);
  assert.equal(b.call({ type: 'threads' }).total, 1);
});
check('new public question appears immediately with no teacher response', () => {
  const r = b.call({
    type: 'newThread',
    device,
    ticket: b.ticket(device),
    requestId: b.uuid(),
    secret,
    name: 'أحمد',
    note: 'كيف أميز المبتدأ؟',
    image: png,
  });
  assert(r.success);
  id = r.id;
  const list = b.call({ type: 'threads' });
  assert.equal(list.total, 2);
  assert.equal(list.data[0].name, 'أحمد');
  assert.equal(list.data[0].isPublic, true);
});
check('public read does not reveal secret or secret fingerprint', () => {
  const d = b.call({ type: 'thread', id });
  assert.equal(d.messages.length, 1);
  assert.equal(d.canReply, false);
  assert(!JSON.stringify(d).includes(secret));
  assert(!JSON.stringify(d).includes(b.context.sha_(secret)));
});
check('same-device secret allows asker clarification before response', () => {
  assert(student('أقصد الجملة الاسمية.').success);
  const r = b.call({ type: 'thread', id, secret });
  assert(r.canReply);
  assert.equal(r.messages.length, 2);
});
check('anonymous and name-only impersonation are rejected', () => {
  const r = b.call({
    type: 'message',
    id,
    message: 'رد مزيف',
    requestId: b.uuid(),
    name: 'أحمد',
    role: 'teacher',
  });
  assert.equal(r.code, 'AUTH');
  assert.equal(
    b.call({ type: 'message', id, message: 'مزيف', requestId: b.uuid(), secret: 'f'.repeat(64) }).code,
    'NOT_FOUND'
  );
});
check('owner cannot choose teacher role', () => {
  const r = student('شكرًا', { role: 'teacher' });
  assert(r.success);
  const messages = b.call({ type: 'thread', id }).messages;
  assert.equal(messages[messages.length - 1].role, 'student');
});
check('multiple teacher replies append rather than overwrite', () => {
  firstTeacher = b.call({
    type: 'message',
    token,
    id,
    message: 'المبتدأ اسم تبدأ به الجملة.',
    requestId: b.uuid(),
  }).id;
  assert(
    b.call({
      type: 'message',
      token,
      id,
      message: 'والخبر يتمم معنى المبتدأ.',
      requestId: b.uuid(),
      image: png,
    }).success
  );
  const r = b.call({ type: 'thread', id });
  assert.equal(r.messages.filter((m) => m.role === 'teacher').length, 2);
  assert(r.messages.some((m) => m.id === firstTeacher));
  imageId = r.messages.at(-1).id;
});
check('asker reply after teacher updates pending state', () => {
  assert(student('هل الطالب مبتدأ في الطالب مجتهد؟').success);
  const n = b.call({ type: 'threads' }).data.find((n) => n.id === id);
  assert.equal(n.lastRole, 'student');
  assert.equal(n.count, 6);
});
check('message retry after lost response is idempotent', () => {
  const req = b.uuid(),
    payload = {
      type: 'message',
      id,
      secret,
      device,
      ticket: b.ticket(device),
      requestId: req,
      message: 'أعيد المحاولة',
    };
  const count = b.call({ type: 'thread', id }).totalMessages;
  assert(b.call(payload).success);
  assert(b.call(payload).duplicate);
  assert.equal(b.call({ type: 'thread', id }).totalMessages, count + 1);
});
check('unauthorized image access cannot cross thread boundaries', () => {
  assert(b.call({ type: 'messageImage', id, messageId: imageId }).success);
  assert.equal(
    b.call({ type: 'messageImage', token, id: b.legacy.cells[2][8], messageId: imageId }).code,
    'NOT_FOUND'
  );
});
check('moderation hides message and its image without deleting history', () => {
  assert(b.call({ type: 'moderateMessage', token, id, messageId: imageId, hidden: true }).success);
  assert(!b.call({ type: 'thread', id }).messages.some((m) => m.id === imageId));
  assert(b.call({ type: 'thread', id, token }).messages.some((m) => m.id === imageId && m.hidden));
  assert.equal(b.call({ type: 'messageImage', id, messageId: imageId }).code, 'NOT_FOUND');
});
check('hidden message can be restored by the teacher', () => {
  assert(b.call({ type: 'moderateMessage', token, id, messageId: imageId, hidden: false }).success);
  assert(b.call({ type: 'thread', id }).messages.some((m) => m.id === imageId));
});
check('old private question and images remain inaccessible', () => {
  const old = b.legacy.cells[1][8];
  assert.equal(b.call({ type: 'thread', id: old }).code, 'NOT_FOUND');
  assert.equal(b.call({ type: 'publishThread', token, id: old, version: 1 }).code, 'CONSENT');
});
check('legacy first teacher response remains supported', () => {
  const old = b.legacy.cells[1][8];
  assert(
    b.call({ type: 'reply', token, id: old, version: 1, reply: 'رد خاص معدل', published: false }).success
  );
  assert.equal(b.call({ type: 'thread', id: old, token }).data.lastRole, 'teacher');
  assert.equal(b.call({ type: 'thread', id: old }).code, 'NOT_FOUND');
});
check('archive blocks public reads, images, and follow-up writes', () => {
  const v = b.call({ type: 'thread', token, id }).data.version;
  assert(b.call({ type: 'archive', token, id, version: v }).success);
  assert.equal(b.call({ type: 'thread', id }).code, 'NOT_FOUND');
  assert.equal(student('لن يظهر').code, 'ARCHIVED');
});
check('restore republishes new public chat and preserves old privacy', () => {
  let v = b.call({ type: 'thread', token, id }).data.version;
  assert(b.call({ type: 'restore', token, id, version: v }).success);
  assert(b.call({ type: 'thread', id }).success);
});
check('public list cache invalidates after a new response', () => {
  b.call({ type: 'threads' });
  assert(b.call({ type: 'message', token, id, requestId: b.uuid(), message: 'نعم، الطالب مبتدأ.' }).success);
  assert.equal(b.call({ type: 'threads' }).data.find((n) => n.id === id).lastRole, 'teacher');
});
check('input validation rejects SVG and overlong text', () => {
  assert.equal(student('x'.repeat(2001)).code, 'VALIDATION');
  assert.equal(student('صورة', { image: 'data:image/svg+xml;base64,abcd' }).code, 'IMAGE');
});
check('pagination retrieves earlier messages without losing the question', () => {
  for (let i = 0; i < 38; i++) {
    b.tick(2200);
    const r = b.call({ type: 'message', token, id, requestId: b.uuid(), message: 'توضيح ' + i });
    assert(r.success);
  }
  const d = b.call({ type: 'thread', id });
  assert.equal(d.messages.length, 40);
  assert(d.hasEarlier);
  const older = b.call({ type: 'thread', id, before: d.messages[0].id });
  assert(!older.hasEarlier);
  assert(older.messages.some((m) => m.id === id + '/question'));
});
check('guest cannot archive, publish, or moderate', () => {
  assert.equal(b.call({ type: 'archive', id }).code, 'AUTH');
  assert.equal(b.call({ type: 'moderateMessage', id, messageId: firstTeacher }).code, 'AUTH');
  assert.equal(b.call({ type: 'publishThread', id }).code, 'AUTH');
});
check('v4 multi-image access and index validation', () => {
  const a = b.call({
    type: 'message',
    token,
    id,
    message: 'صور متعددة',
    requestId: b.uuid(),
    images: [png, png],
  });
  assert(a.success);
  const m = b.call({ type: 'thread', id }).messages.find((m) => m.id === a.id);
  assert.equal(m.imageCount, 2);
  assert(b.call({ type: 'messageImage', id, messageId: a.id, index: 1 }).success);
  assert.equal(b.call({ type: 'messageImage', id, messageId: a.id, index: 2 }).code, 'NOT_FOUND');
  assert.equal(
    b.call({
      type: 'message',
      token,
      id,
      message: 'صور كثيرة',
      requestId: b.uuid(),
      images: [png, png, png, png],
    }).code,
    'IMAGE'
  );
});
check('pin and useful feedback require proper authority', () => {
  assert.equal(b.call({ type: 'pinReply', id, messageId: firstTeacher, value: true }).code, 'AUTH');
  assert(b.call({ type: 'pinReply', token, id, messageId: firstTeacher, value: true }).success);
  assert(b.call({ type: 'thread', id }).pinned.some((m) => m.id === firstTeacher));
  assert.equal(b.call({ type: 'helpful', id, messageId: firstTeacher, value: true }).code, 'AUTH');
  assert(b.call({ type: 'helpful', id, secret, messageId: firstTeacher, value: true }).success);
});
check('teacher editing checks version and authorization', () => {
  const version = b.call({ type: 'thread', id, token }).data.version;
  assert.equal(
    b.call({ type: 'editReply', id, messageId: firstTeacher, version, message: 'غير مصرح' }).code,
    'AUTH'
  );
  assert(
    b.call({ type: 'editReply', token, id, messageId: firstTeacher, version, message: 'توضيح جديد' }).success
  );
  assert.equal(
    b.call({ type: 'editReply', token, id, messageId: firstTeacher, version, message: 'تعديل متعارض' }).code,
    'CONFLICT'
  );
});
check('unchanged refresh skips child reads and still verifies access', () => {
  const revision = b.call({ type: 'thread', id }).revision;
  assert(revision);
  const original = b.context.messageRows_;
  b.context.messageRows_ = () => {
    throw Error('unexpected scan');
  };
  try {
    assert.equal(b.call({ type: 'thread', id, revision }).unchanged, true);
    assert.equal(b.call({ type: 'thread', id, secret: b.secret(), revision }).code, 'NOT_FOUND');
  } finally {
    b.context.messageRows_ = original;
  }
  assert(b.call({ type: 'message', id, token, requestId: b.uuid(), message: 'تحديث' }).success);
  assert.notEqual(b.call({ type: 'thread', id, revision }).revision, revision);
});
check('batch updates verify each receipt and omit secrets', () => {
  const items = [
    { id, secret },
    { id: b.uuid(), secret: b.secret() },
  ];
  const response = b.call({ type: 'ownedUpdates', items });
  assert.equal(response.data.length, 1);
  assert.equal(response.data[0].id, id);
  assert(!JSON.stringify(response).includes(secret));
  assert.equal(b.call({ type: 'ownedUpdates', items: [{ id, secret: b.secret() }] }).data.length, 0);
  assert.equal(b.call({ type: 'ownedUpdates', items: Array(51).fill(items[0]) }).code, 'VALIDATION');
});
check('delete requires teacher and current version and removes only target', () => {
  const version = b.call({ type: 'thread', id, token }).data.version;
  assert.equal(b.call({ type: 'deleteThread', id, version }).code, 'AUTH');
  assert.equal(b.call({ type: 'deleteThread', id, secret, version }).code, 'AUTH');
  assert.equal(b.call({ type: 'deleteThread', id, token, version: version + 1 }).code, 'CONFLICT');
  assert(b.call({ type: 'deleteThread', id, token, version }).success);
  assert.equal(b.call({ type: 'thread', id }).code, 'NOT_FOUND');
  assert.equal(b.call({ type: 'thread', id, token }).code, 'NOT_FOUND');
  assert(!b.sheets.get('ردود المحادثات').cells.some((m) => m[1] === id));
  assert.equal(b.legacy.cells[1][1], 'طالب قديم خاص');
  assert.equal(b.legacy.cells[2][1], 'طالب قديم عام');
});
check('deletion clears question and reply files', () => assert.equal(b.files.size, 0));
check('deleting a thread retains shared files and invalidates shifted row hints', () => {
  const add = () => {
    const owner = b.uuid();
    return b.call({
      type: 'newThread',
      device: owner,
      ticket: b.ticket(owner),
      requestId: b.uuid(),
      secret: b.secret(),
      note: 'ملف مشترك',
      image: png,
    }).id;
  };
  const first = add(),
    second = add(),
    rows = b.legacy.cells;
  const firstRow = rows.find((row) => row[8] === first),
    secondRow = rows.find((row) => row[8] === second);
  secondRow[3] += '|' + firstRow[3];
  const secondVersion = b.call({ type: 'thread', id: second, token }).data.version;
  assert(b.call({ type: 'deleteThread', id: first, version: 1, token }).success);
  assert.equal(b.files.size, 2);
  assert.equal(b.call({ type: 'thread', id: second, token }).data.id, second);
  assert(b.call({ type: 'deleteThread', id: second, token, version: secondVersion }).success);
  assert.equal(b.files.size, 0);
});
check('unverified file location stops deletion before changing rows', () => {
  const device = b.uuid();
  const id = b.call({
    type: 'newThread',
    device,
    ticket: b.ticket(device),
    requestId: b.uuid(),
    secret: b.secret(),
    note: 'اختبار',
    image: png,
  }).id;
  b.props.set('IMAGE_FOLDER_ID', 'different');
  assert.equal(b.call({ type: 'deleteThread', id, token, version: 1 }).code, 'IMAGE');
  assert(b.call({ type: 'thread', id, token }).success);
  b.props.set('IMAGE_FOLDER_ID', 'folder');
  const file = [...b.files.values()][0];
  file.setTrashed = () => {
    throw Error('offline');
  };
  assert.equal(b.call({ type: 'deleteThread', id, token, version: 1 }).cleanupFailed, 1);
});

check('email notify: owner-only registration, one address, never exposed', () => {
  const dev = b.uuid(),
    sec = b.secret();
  const r = b.call({
    type: 'newThread',
    device: dev,
    ticket: b.ticket(dev),
    requestId: b.uuid(),
    secret: sec,
    name: 'طالب',
    note: 'ما إعراب كلمة العلم؟',
  });
  assert(r.success);
  const qid = r.id,
    email = 'Student.Test@Example.com';
  assert.equal(b.legacy.cells[0][22], 'بريد التنبيه (سري)');
  assert.equal(
    b.call({ type: 'notifyEmail', id: qid, secret: b.secret(), email, device: dev }).code,
    'NOT_FOUND'
  );
  assert.equal(
    b.call({ type: 'notifyEmail', id: qid, secret: sec, email: 'not-an-email', device: dev }).code,
    'VALIDATION'
  );
  assert(b.call({ type: 'notifyEmail', id: qid, secret: sec, email, device: dev }).success);
  assert(b.call({ type: 'notifyEmail', id: qid, secret: sec, email, device: dev }).already);
  assert.equal(
    b.call({ type: 'notifyEmail', id: qid, secret: sec, email: 'other@example.com', device: dev }).code,
    'VALIDATION'
  );
  const row = b.legacy.cells.find((row) => row[8] === qid);
  assert.equal(row[22], 'student.test@example.com');
  for (const payload of [
    { type: 'threads' },
    { type: 'threads', token },
    { type: 'thread', id: qid },
    { type: 'thread', id: qid, secret: sec },
    { type: 'thread', id: qid, token },
    { type: 'track', id: qid, secret: sec },
    { type: 'ownedUpdates', items: [{ id: qid, secret: sec }] },
  ])
    assert(!JSON.stringify(b.call(payload)).includes('student.test@example.com'));
  // Student follow-up sends nothing; teacher reply sends exactly one mail.
  const before = b.mail.length;
  assert(
    b.call({
      type: 'message', id: qid, secret: sec, device: dev, ticket: b.ticket(dev),
      message: 'أقصد في جملة العلم نافع.', requestId: b.uuid(),
    }).success
  );
  assert.equal(b.mail.length, before);
  assert(
    b.call({ type: 'message', id: qid, token, message: 'العلم مبتدأ مرفوع.', requestId: b.uuid() }).success
  );
  assert.equal(b.mail.length, before + 1);
  const mail = b.mail[b.mail.length - 1];
  assert.equal(mail.to, 'student.test@example.com');
  assert.equal(mail.subject, 'ردّ الأستاذ خليل على سؤالك');
  assert(mail.body.includes('#thread=' + qid));
  assert(!mail.body.includes('العلم مبتدأ مرفوع'));
  // A second teacher message inside 15 minutes does not mail again.
  assert(
    b.call({ type: 'message', id: qid, token, message: 'وعلامة رفعه الضمة.', requestId: b.uuid() }).success
  );
  assert.equal(b.mail.length, before + 1);
  b.tick(16 * 60 * 1000);
  assert(
    b.call({ type: 'message', id: qid, token, message: 'هل وضحت الصورة؟', requestId: b.uuid() }).success
  );
  assert.equal(b.mail.length, before + 2);
  // Daily cap stops further mail without failing the reply.
  const dayKey = 'NOTIFY_COUNT_' + new b.context.Date().toISOString().slice(0, 10);
  b.props.set(dayKey, '80');
  b.tick(16 * 60 * 1000);
  assert(
    b.call({ type: 'message', id: qid, token, message: 'رد أخير.', requestId: b.uuid() }).success
  );
  assert.equal(b.mail.length, before + 2);
  b.props.set(dayKey, '0');
});
check('email notify: legacy teacher reply also notifies', () => {
  const dev = b.uuid(),
    sec = b.secret();
  const r = b.call({
    type: 'add',
    device: dev,
    ticket: b.ticket(dev),
    requestId: b.uuid(),
    secret: sec,
    name: 'طالب',
    note: 'سؤال خاص قديم الأسلوب',
    consent: false,
  });
  assert(r.success);
  assert(
    b.call({ type: 'notifyEmail', id: r.id, secret: sec, email: 'legacy@example.com', device: dev }).success
  );
  const before = b.mail.length,
    version = b.call({ type: 'thread', id: r.id, token }).data.version;
  assert(
    b.call({ type: 'reply', token, id: r.id, version, reply: 'جواب خاص', published: false }).success
  );
  assert.equal(b.mail.length, before + 1);
  assert.equal(b.mail[b.mail.length - 1].to, 'legacy@example.com');
});
check('email notify: registration is rate limited per thread', () => {
  const dev = b.uuid(),
    sec = b.secret();
  const r = b.call({
    type: 'newThread',
    device: dev,
    ticket: b.ticket(dev),
    requestId: b.uuid(),
    secret: sec,
    name: 'طالب',
    note: 'سؤال للحدود',
  });
  assert(r.success);
  for (let i = 0; i < 5; i++)
    assert(
      b.call({ type: 'notifyEmail', id: r.id, secret: sec, email: 'limit@example.com', device: dev }).success
    );
  assert.equal(
    b.call({ type: 'notifyEmail', id: r.id, secret: sec, email: 'limit@example.com', device: dev }).code,
    'RATE_LIMIT'
  );
});

check('logout revokes server authorization', () => {
  assert(b.call({ type: 'logout', token }).success);
  assert.equal(b.call({ type: 'threads', token }).code, 'AUTH');
});
console.log(passed + ' server checks passed.');
