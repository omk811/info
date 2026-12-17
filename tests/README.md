اختبارات معزولة لا تتصل بجدول Google الحقيقي. من جذر المستودع شغّل: node tests/server.test.cjs
تحتاج Node.js فقط، ولا تستخدم كلمة مرور الإدارة الفعلية؛ كل الأسماء والبيانات وكلمة المرور في المحاكاة تجريبية.

اختبار الواجهة من جذر المشروع يحتاج إلى Chrome وplaywright-core. يمكن تثبيت أداة الاختبار خارج المستودع عبر PowerShell.

~~~powershell
npm.cmd install --prefix "$env:TEMP\info-review-tools" playwright-core@1.66.0 --ignore-scripts --no-audit --no-fund
$env:NODE_PATH="$env:TEMP\info-review-tools\node_modules"
node tests/browser.cjs
~~~

يمكن تعيين CHROME_PATH لمسار المتصفح. يعترض الاختبار طلبات التطبيق ويستخدم خادمًا وهميًا، ويختبر التحميل والتحديث والإخفاء وتعدد المرفقات ومسح بيانات المتصفح ودخول الإدارة وفتح الواجهة دون اتصال. تغيير عرض Chrome لا يغطي سلوك لوحات المفاتيح الفعلية أو Safari.
