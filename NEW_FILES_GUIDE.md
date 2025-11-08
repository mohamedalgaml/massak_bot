# ملفات المطابقة الذكية الجديدة

## الملفات المنشأة

### 1. الخدمات الجديدة
- `services/smartMatchService.js` - خدمة المطابقة الذكية الرئيسية
- `services/smartMatchScheduler.js` - جدولة المهام التلقائية

### 2. الواجهات البرمجية الجديدة  
- `routes/smartMatches.js` - API المطابقة الذكية

### 3. سكريبتات التحديث والاختبار
- `scripts/update-smart-matching-database.js` - تحديث قاعدة البيانات
- `test-smart-matching.js` - اختبار النظام

### 4. التوثيق
- `SMART_MATCHING_README.md` - دليل شامل للنظام الجديد

## تحديث الملفات الموجودة

### server.js
تم تحديث الملف ليشمل:
- استيراد الخدمات الجديدة
- إضافة route `/api/smart-matches`
- تهيئة جدولة المطابقة الذكية
- تحديث فحص صحة النظام

## كيفية الاستخدام

### 1. تشغيل الخادم
```bash
npm start
```

### 2. تحديث قاعدة البيانات
```bash
node scripts/update-smart-matching-database.js
```

### 3. اختبار النظام
```bash
node test-smart-matching.js
```

## الميزات المضافة

### المطابقة الذكية
- خوارزمية متقدمة تحلل 5 معايير
- نظام نقاط مرجح لضمان الدقة
- تحليل ذكي بالذكاء الاصطناعي
- تصنيف المطابقات إلى 5 مستويات

### الجدولة التلقائية
- مطابقة تلقائية كل 6 ساعات
- تحليل يومي في الساعة 2 صباحاً
- تقرير أسبوعي كل إثنين
- تنظيف البيانات كل أحد

### الواجهات البرمجية الجديدة
- `/api/smart-matches/smart/:requestId` - البحث الذكي
- `/api/smart-matches/auto-match-all` - المطابقة التلقائية
- `/api/smart-matches/statistics` - الإحصائيات
- `/api/smart-matches/analyze-match` - التحليل المتقدم
- `/api/smart-matches/recommendations/:userId` - التوصيات

## قاعدة البيانات

### الجداول المضافة
1. `user_match_interactions` - تفاعلات المستخدمين
2. `system_reports` - تقارير النظام

### التحديثات
- جدول `matches`: إضافة تحليل الذكاء الاصطناعي
- جدول `notifications`: إضافة حالة القراءة

## إعدادات البيئة المطلوبة

```env
# قاعدة البيانات
DB_HOST=localhost
DB_PORT=5432
DB_NAME=realestate_automation
DB_USER=postgres
DB_PASSWORD=your_password

# الذكاء الاصطناعي
GOOGLE_AI_API_KEY=your_api_key

# البريد الإلكتروني
SMTP_HOST=smtp.gmail.com
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password

# SMS (اختياري)
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_PHONE_NUMBER=your_number
```

## الأمان

- جميع الخدمات محمية بـ JWT
- تشفير كلمات المرور
- حماية من CSRF
- تحديد معدل الطلبات
- تسجيل شامل للعمليات

## المراقبة

- سجلات مفصلة لكل عملية
- مراقبة الأداء
- تتبع الأخطاء
- إحصائيات الاستخدام

## الصيانة

- تنظيف تلقائي للبيانات القديمة
- نسخ احتياطية مجدولة
- تحديثات أمنية
- مراقبة مساحة التخزين

---

تم تطوير نظام المطابقة الذكية بنجاح! 🎉