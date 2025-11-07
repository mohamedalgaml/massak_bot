# تعليمات التشغيل على Windows

## المتطلبات الأساسية

### 1. تثبيت Node.js
- قم بتحميل وتثبيت Node.js من الموقع الرسمي: https://nodejs.org/
- تأكد من اختيار الإصدار LTS (Long Term Support)
- بعد التثبيت، افتح Command Prompt أو PowerShell واكتب:
```cmd
node --version
npm --version
```

### 2. تثبيت PostgreSQL
- قم بتحميل وتثبيت PostgreSQL من: https://www.postgresql.org/download/windows/
- أو استخدم PostgreSQL مع XAMPP إذا كنت تفضله
- تأكد من تشغيل خدمة PostgreSQL بعد التثبيت

### 3. تثبيت Redis (اختياري لكنه موصى به)
- قم بتحميل Redis for Windows من: https://github.com/tporadowski/redis/releases
- أو استخدم Docker Desktop مع صورة Redis الرسمية

## خطوات التثبيت والتشغيل

### 1. فتح المشروع
- افتح Command Prompt أو PowerShell
- انتقل إلى مجلد المشروع:
```cmd
cd path\to\realestate-automation
```

### 2. تثبيت التبعيات
```cmd
npm install
```

### 3. إعداد ملف البيئة
- انسخ ملف `.env.example` إلى `.env`
- افتح ملف `.env` وأدخل بيانات الاتصال الخاصة بك
```cmd
copy .env.example .env
```

### 4. إعداد قاعدة البيانات
```cmd
npm run setup-db
```

### 5. تشغيل النظام
```cmd
npm run start:win
```

أو يمكنك النقر نقرًا مزدوجًا على ملف `start.bat`

## البدء السريع

1. تأكد من تشغيل PostgreSQL
2. افتح ملف `.env` وأدخل بياناتك
3. شغل `npm run setup-db` مرة واحدة فقط
4. شغل `npm run start:win` أو انقر على `start.bat`

## ملاحظات مهمة

- إذا واجهت مشاكل في التثبيت، تأكد من أن Node.js مثبت بشكل صحيح
- تأكد من أن PostgreSQL يعمل على المنفذ الافتراضي (5432)
- إذا كنت تستخدم Redis، تأكد من تشغيله على المنفذ 6379
- جميع المسارات في النظام متوافقة مع Windows

## حل المشاكل الشائعة

### خطأ في اتصال قاعدة البيانات
- تأكد من تشغيل PostgreSQL
- تحقق من بيانات الاتصال في ملف `.env`
- تأكد من إنشاء قاعدة البيانات بالاسم الصحيح

### خطأ في تثبيت التبعيات
```cmd
npm cache clean --force
npm install
```

### خطأ في منفذ مشغول
- تغيير منفذ التطبيق في ملف `.env` من PORT=3000 إلى منفذ آخر

## الاتصال والتسجيل

بعد تشغيل النظام:
- افتح المتصفح واذهب إلى: http://localhost:3000
- سيظهر لك صفحة تسجيل الدخول
- استخدم البيانات الافتراضية أو أنشئ حساب جديد