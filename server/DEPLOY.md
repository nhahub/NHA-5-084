# دليل النشر (Deployment) — Gold POS

نظام من جزأين: Given API (Node/Express رمزياًً TypeScript/Prisma/MySQL) وواجهة (Vite/React).
هذا الدليل للنشر على خادم واحد (التكوين الحالي: ≤20 مستخدم متزامن — لا حاجة لموازنة أحمال).

## 1) المتطلبات السابقة
- Node.js 20+ و npm
- MySQL 8+  (التجريب الحالي MariaDB/MySQL عن بُعد)
- الوصول إلى الخادم: SSH

## 2) التحضير المحلي
```powershell
# من مجلد server/
npm ci
npm run typecheck          # لا أخطاء
npm run test               # وحدة + تكامل معاً (كلاهما سبق ومر)
npm run build              # ينتج dist/

# من مجلد client/ — بناء الواجهة (الخادم يقدّمها في الإنتاج عبر CLIENT_DIST)
npm ci
npm run build              # ينتج dist/ داخل client/
```

## 3) نقل الملفات إلى الخادم
انقل محتويات `server/` مع استبعاد `node_modules/` و `dist/` و `.env`، أو ادفع عبر git و clone على الخادم.
لا يُرفع أبدًا: `.env`, `backups/` (مستثناه في .gitignore), أي dump لقاعدة البيانات.

## 4) التهيئة على الخادم
انشئ `server/.env` من `.env.example` مع تغيير القيم:
- `NODE_ENV=production`
- `PORT=4000` (أو ما يعيده الـ reverse proxy)
- `DATABASE_URL` = قاعدة الإنتاج، مع `?connection_limit=20&pool_timeout=15&connect_timeout=10`
- `JWT_ACCESS_SECRET` و `JWT_REFRESH_SECRET`: **انشئ عشوائيًا وقويًا** (أكثر من 32 حرفًا)
  - مثال: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
  - يجب أن تتطابق الأسرار مع ما توقّعته الواجهة أثناء البناء؟ لا — سر التوقيع فقط في الخادم.
- `CLIENT_ORIGIN` = الـ URL الكامل للواجهة المنشورة (قد يكون متعددًا بـ فواصل). عند production **يُلغي النظام أي origin غير مدرج** هنا (حماية CORS).
- `CLIENT_DIST` = مسار مجلد الواجهة المبنية، مثل `../client/dist` — عند تعريفه **يقدّم Express الواجهة تلقائيًا** (دومين واحد وعملية واحدة)، وتصبح وصفة nginx أدناه كافية.
- `ADMIN_INITIAL_PASSWORD` = كلمة مرور الأدمن الرئيسي لأول تشغيل لقاعدة فارغة (تهيئ `db:seed` فقط، ولا تُطبع).

## 5) بناء قاعدة البيانات والترحيلات
```bash
cd server
npm run db:generate        # توليد Prisma Client
npm run db:deploy          # prisma migrate deploy — يطبّق الترحيلات المسجلة فقط
npm run db:seed            # حقوق الأدمن الأولي (انظر أدناه)
```
### قواعد الترحيلات الحرجة
- لا تعدّل `prisma/migrations/*` الموجودة بعد نشرها — إن العبيث التاريخ يكسر `migrate deploy`.
- إن تغيّر أي مخطط مستقبلاً: `npm run db:migrate -- --name ...` محليًا، قدها ثم `db:deploy` على الخادم.
- إن خالف الخادم (مثل تم تطبيق migration يدويًا خارج prisma): استخدم `npx prisma migrate resolve --applied <name>` في الخادم،
  ولا تحذف مجلد migration إطلاقًا.

### الحسابات الأولية (من seed)
- عند الإنتاج يُنشئ seed **الأدمن الرئيسي فقط** برقم هاتفه الافتراضي `01294987710` وكلمة المرور من
  `ADMIN_INITIAL_PASSWORD` (تمريرها كمتغير للـ seed كالتالي عند أول تشغيل لقاعدة فارغة):
  ```bash
  ADMIN_INITIAL_PASSWORD="كلمة-مرور-قوية" npm run db:seed
  ```
- **غيّر** كلمة المرور فور أول دخول من صفحة «المستخدمين — تعديل الحساب»، ثم أنشئ حسابات الكاشير
  والمحطات من نفس الصفحة، وليكن تعطيل/تغيير الحساب الافتراضي عند الرغبة في إخفاء رقم `01294987710`.
- في التطوير فقط يُنشئ seed أيضًا أدمنين إضافيين (`01060000001`, `01060000002`) وكاشير افتراضيين — لا تؤثّر على الإنتاج.

## 6) الإدارة (PM2)
```bash
npm i -g pm2
cd server
pm2 start dist/index.js --name pos --merge-logs
pm2 save
pm2 startup                # إعادة التشغيل عند إقلاع النظام
```
- الإيقاف الآمن مدمج (SIGINT/SIGTERM): يكمل الطلبات الرائجة ثم يغلق مهلة أقصاها 10 ثوانٍ.
- اعرض السجلات: `pm2 logs pos`
- يتحقق المراقب: `GET /health` (خارج معدل الطلبات) → `{"status":"ok","db":"up"}`

## 7) Reverse proxy (Nginx مثال)
```nginx
server {
  listen 80;
  server_name pos.example.com;
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;      # ضروري لـ Socket.IO
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
  }
}
```
- الـ server يشمل `app.set('trust proxy', 1)` و Socket.IO بحاجة لممر WebSocket أعلاه.
- في الإنتاج مع `CLIENT_DIST` يقدّم نفس الخادم الواجهة؛ وصفة nginx أعلاه تمرر كل شيء إلى :4000
  (static + `/api` + `/socket.io`) — لا حاجة لأي إعداد إضافي في nginx. بدون `CLIENT_DIST` المفترض
  وجود خادم static منفصل للواجهة.
- أضف HTTPS عبر Certbot لإتاحة `CLIENT_ORIGIN=https://...`. خلف Cloudflare أو أكثر من proxy واحد:
  رفع `trust proxy` إلى 2+ (الآن 1 = hop واحد فقط).
- قبل شراء الدومين/الإصدار العام: شغّل على الـ IP مباشرة واجعل `CLIENT_ORIGIN=http://IP:4000` —
  لا يحتاج أي تغيير كود، فقط قيمة البيئة + SSL لاحقًا.
- عملية PM2 واحدة = مخزن Socket.IO داخل الذاكرة (كافٍ). عند تشغيل أكثر من مثيل مستقبلاً:
  يُضاف `@socket.io/redis-adapter`.
- `connection_limit=20` مناسب لعدد المستخدمين المتوقع (≤20). عند النمو لطلبات كثيرة متوازية:
  ارفعه إلى 50 (يستحسن مع اختبار تحميل قبلها).

## 8) النسخ الاحتياطي
- `backups/` خارج git (مهم) — ضعه خارج جذر المشروع عند النشر أو في متغير نسخ.
- نسخة كاملة دورية (cron يومي):
```bash
30 2 * * * mysqldump -uUSER -pPASS pos_gold > /var/backups/pos_$(date +\%F_\%H\%M).sql && find /var/backups -name 'pos_*.sql' -mtime +14 -delete
```
- تحقّق شهريًّا من استعادة نسخة فارغة (drop + import + `db:deploy`).

## 9) ASGIّ — التحقق بعد النشر
```
health → 200 {db: up}
login → 200 يعيد user+accessToken+refreshToken
branches (مع توكن) → 200
socket.io-client يتصل بـ / (handshake مع auth.token)
logout → يبطل التوكن فورًا (والمفتاح refresh)
```

## 10) حدود التشغيل الحالية (معروفة ومقصودة)
- ≤20 مستخدم متزامن — pool 20 مناسب.
- logout نفس الجهاز يُبطل أيضًا أجهزة المستخدم الأخرى (tokenVersion واحد) — سلوك مقصود للبساطة.
- `apilimiter` 600/15د لكل IP في الإنتاج؛ login 20/15د؛ refresh 120/15د.