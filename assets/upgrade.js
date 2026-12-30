(() => {
  'use strict';
  const by = (id) => document.getElementById(id);
  const admin = document.body.dataset.mode === 'admin';
  const tools = document.createElement('div');
  tools.className = 'upgrade-tools';
  const button = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn soft';
    b.textContent = label;
    b.onclick = fn;
    tools.append(b);
    return b;
  };
  let large = false;
  try {
    large = localStorage.getItem('info.large') === '1';
  } catch {}
  const font = button('تكبير الخط', () => {
    large = !large;
    apply();
    try {
      localStorage.setItem('info.large', large ? '1' : '0');
    } catch {}
  });
  function apply() {
    document.documentElement.dataset.reading = large ? 'large' : 'normal';
    font.textContent = large ? 'حجم الخط العادي' : 'تكبير الخط';
    font.setAttribute('aria-pressed', String(large));
  }
  apply();
  let installEvent;
  const install = button('تثبيت التطبيق', async () => {
    if (installEvent) {
      const event = installEvent;
      installEvent = null;
      await event.prompt();
      await event.userChoice;
      return;
    }
    alert(
      'من قائمة المتصفح اختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية. على iPhone وiPad استخدم المشاركة في Safari ثم إضافة إلى الشاشة الرئيسية.'
    );
  });
  if (admin) install.hidden = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
  });
  window.addEventListener('appinstalled', () => {
    install.hidden = true;
  });
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) install.hidden = true;
  const footer = !admin && document.querySelector('.home-footer');
  if (footer) footer.append(tools);
  else document.querySelector('.brandbar')?.after(tools);
  const note = document.createElement('div');
  note.className = 'offline-note';
  note.setAttribute('role', 'status');
  note.textContent = 'لا يوجد اتصال بالإنترنت. يمكنك كتابة مسودة ثم إعادة المحاولة عند الاتصال.';
  function connectivity() {
    note.hidden = navigator.onLine;
  }
  window.addEventListener('online', connectivity);
  window.addEventListener('offline', connectivity);
  connectivity();
  tools.after(note);
  if (admin) {
    const stats = document.createElement('section');
    stats.className = 'upgrade-tools';
    stats.setAttribute('aria-label', 'إحصائيات المجالات');
    by('adminStats')?.after(stats);
    document.addEventListener('info:stats', (e) => {
      stats.replaceChildren();
      const d = e.detail;
      for (const [label, n] of Object.entries({
        'تم الرد': d.replied,
        مؤرشفة: d.archived,
        ...(d.categories || {}),
      })) {
        const item = document.createElement('span');
        item.textContent = label + ': ' + Number(n || 0).toLocaleString('ar-OM');
        item.className = 'btn soft';
        stats.append(item);
      }
    });
  }
  const list = by('messages');
  if (list) {
    const enhance = () => {
      for (const article of list.querySelectorAll('.message.teacher')) {
        if (article.querySelector('.copy-reply')) continue;
        const body = article.querySelector('.body-text');
        if (!body) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'moderate copy-reply';
        b.textContent = 'نسخ الإجابة';
        b.onclick = async () => {
          try {
            await navigator.clipboard.writeText(body.textContent);
            b.textContent = 'تم النسخ';
          } catch {
            b.textContent = 'تعذر النسخ';
          }
        };
        article.querySelector('.message-foot')?.append(b);
      }
    };
    new MutationObserver(enhance).observe(list, { childList: true });
    enhance();
  }
  if (!admin && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
})();
