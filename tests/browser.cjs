const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  { backend } = require('./backend.cjs');
(async () => {
  const b = backend();
  b.init();
  const device = b.uuid(),
    secret = b.secret(),
    id = b.uuid();
  assert(
    b.call({
      type: 'newThread',
      requestId: id,
      device,
      secret,
      ticket: b.ticket(device),
      note: 'سؤال تجريبي',
    }).success
  );
  const token = b.call({ type: 'login', password: 'Test-password-2026!' }).token;
  for (let i = 0; i < 42; i++)
    assert(b.call({ type: 'message', id, token, message: 'رد ' + i, requestId: b.uuid() }).success);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' }),
      errors = [];
    page.setDefaultTimeout(4500);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.route('**/*', (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (
        u.hostname === 'app.test' &&
        /^\/(?:index\.html|admin\.html|manifest\.webmanifest|assets\/[a-z0-9.-]+)$/.test(u.pathname)
      )
        return route.fulfill({ path: '.' + u.pathname });
      if (u.hostname === 'script.google.com')
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: b.call(req.postDataJSON()),
        });
      return route.abort();
    });
    await page.addInitScript(
      ({ id, secret }) => {
        if (sessionStorage.seeded) return;
        sessionStorage.seeded = '1';
        localStorage.setItem('khalil.chat.owned', JSON.stringify({ [id]: { secret } }));
      },
      { id, secret }
    );
    await page.goto('https://app.test/index.html');
    await page.click('[data-thread="' + id + '"]');
    await page.click('#messages .loadmore');
    await page.waitForFunction(() => document.querySelectorAll('article.message').length === 43);
    await page.evaluate(() => refreshThread(false, true));
    assert.equal(await page.locator('article.message').count(), 43);
    b.tick(5000);
    assert(b.call({ type: 'message', id, token, message: 'تحديث', requestId: b.uuid() }).success);
    await page.evaluate(() => refreshThread(false, true));
    assert.equal(await page.locator('article.message').count(), 44);
    const first = b.sheets.get('ردود المحادثات').cells[1][0];
    assert(b.call({ type: 'moderateMessage', id, token, messageId: first, hidden: true }).success);
    await page.evaluate(() => refreshThread(false, true));
    assert.equal(await page.locator('[data-message="' + first + '"]').count(), 0);
    assert.equal(await page.locator('article.message').count(), 43);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [740, 360],
      [768, 1024],
      [820, 1180],
      [1024, 768],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(100);
      const over = await page.evaluate(() =>
        ['app', 'conversation', 'messages', 'messageForm'].filter((id) => {
          const n = document.getElementById(id);
          return n.scrollWidth > n.clientWidth + 2;
        })
      );
      console.log(width, over);
      assert.deepEqual(over, []);
      // مقياس سلس: عمود المحتوى وخط القراءة لا يعودان إلى الضخامة
      assert(
        await page.evaluate((w) => {
          const app = document.getElementById('app').getBoundingClientRect(),
            body = document.querySelector('.body-text');
          return app.width <= 841 && (!body || parseFloat(getComputedStyle(body).fontSize) <= (w <= 760 ? 17.5 : 18.5));
        }, width),
        'oversized scale at width ' + width
      );
      // زر العودة إلى الرئيسية ظاهر في كل المقاسات، لا على الهاتف فقط
      assert(
        await page.evaluate(() => {
          const b = document.getElementById('backButton'),
            r = b.getBoundingClientRect();
          return getComputedStyle(b).display !== 'none' && r.width > 0 && r.height > 0;
        }),
        'back button hidden at width ' + width
      );
    }
    await page.setViewportSize({ width: 720, height: 800 });
    await page.fill('#messageText', 'نص');
    await page.press('#messageText', 'End');
    await page.press('#messageText', 'Enter');
    assert.equal(await page.inputValue('#messageText'), 'نص\n');
    await page.evaluate(() => openNew());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'askText');
    await page.fill('#askText', 'سؤال تجريبي');
    await page.waitForSelector('#similarBox:not([hidden])');
    await page.setInputFiles(
      '#askImage',
      [1, 2, 3].map((i) => ({
        name: i + '.png',
        mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64'),
      }))
    );
    assert.equal(await page.locator('.file-preview').count(), 3);
    await page.locator('.file-preview').nth(1).click();
    assert.equal(await page.locator('.file-preview').count(), 2);
    await page.fill('#askText', 'ما إعراب كلمة العلم في جملة العلم نافع؟');
    b.tick(2000);
    await page.click('#askSend');
    await page.waitForSelector('#notifyCard:not([hidden])');
    assert.equal(await page.textContent('#chatName'), 'طالب');
    await page.fill('#notifyEmail', 'browser.test@example.com');
    await page.click('#notifySend');
    await page.waitForFunction(() =>
      document.getElementById('notifyStatus').textContent.includes('تم')
    );
    const askedId = await page.evaluate(() => location.hash.match(/[a-f0-9-]{36}/)[0]);
    const mailBefore = b.mail.length;
    assert(
      b.call({ type: 'message', id: askedId, token, message: 'العلم مبتدأ مرفوع.', requestId: b.uuid() })
        .success
    );
    assert.equal(b.mail.length, mailBefore + 1);
    assert.equal(b.mail[b.mail.length - 1].to, 'browser.test@example.com');
    // العودة إلى الرئيسية بزر الترويسة على مقاس حاسوب، ثم بزر رجوع المتصفح
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('#backButton');
    await page.waitForFunction(
      () =>
        getComputedStyle(document.getElementById('home')).display !== 'none' &&
        !!document.getElementById('askText').offsetParent &&
        !location.hash
    );
    // عنوان الرئيسية ومربع السؤال بمقياس لين على الحاسوب والهاتف
    assert.equal(
      await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ask-card h1')).fontSize) <= 30),
      true
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () =>
          parseFloat(getComputedStyle(document.querySelector('.ask-card h1')).fontSize) <= 24 &&
          parseFloat(getComputedStyle(document.getElementById('askText')).fontSize) >= 16
      )
    );
    await page.click('[data-thread="' + askedId + '"]');
    await page.waitForSelector('#threadView:not([hidden]) article.message');
    await page.goBack();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.getElementById('home')).display !== 'none' &&
        !document.getElementById('app').classList.contains('is-open')
    );
    page.once('dialog', (dialog) => dialog.accept());
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'مسح بياناتي من الجهاز' }).click(),
    ]);
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(localStorage.getItem('khalil.chat.owned') || '{}')),
      {}
    );
    await page.goto('https://app.test/admin.html');
    await page.fill('#password', 'Test-password-2026!');
    await page.press('#password', 'Enter');
    await page.click('[data-thread="' + id + '"]');
    await page.waitForSelector('article.message');
    assert.deepEqual(errors, []);
    const offline = await browser.newContext();
    try {
      await offline.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (
          u.hostname === 'offline.test' &&
          /^\/(?:index\.html|service-worker\.js|manifest\.webmanifest|assets\/[a-z0-9.-]+)$/.test(u.pathname)
        )
          return route.fulfill({ path: '.' + u.pathname });
        return route.abort();
      });
      const app = await offline.newPage();
      app.setDefaultTimeout(6000);
      await app.goto('https://offline.test/index.html');
      await app.waitForFunction(() => navigator.serviceWorker.controller !== null);
      const resources = await app.evaluate(async () =>
        (await (await caches.open((await caches.keys())[0])).keys()).map((r) => r.url)
      );
      assert(resources.every((url) => url.startsWith('https://offline.test/') && !url.includes('admin')));
      assert(resources.some((url) => url.includes('icon-512.png')));
      await offline.setOffline(true);
      await offline.unrouteAll();
      await app.reload({ timeout: 6000 });
      await app.waitForSelector('.offline-note');
      assert(await app.evaluate(() => typeof openNew === 'function'));
    } finally {
      await offline.close();
    }
    console.log('Browser checks passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
