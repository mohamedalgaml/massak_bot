#!/bin/bash

echo "======================================"
echo "اختبار نظام أتمتة العقارات"
echo "======================================"
echo

# التحقق من وجود Node.js
echo "1. فحص Node.js..."
if command -v node > /dev/null 2>&1; then
    echo "✅ Node.js متوفر: $(node --version)"
else
    echo "❌ Node.js غير مثبت"
    exit 1
fi

# التحقق من وجود npm
echo "2. فحص npm..."
if command -v npm > /dev/null 2>&1; then
    echo "✅ npm متوفر: $(npm --version)"
else
    echo "❌ npm غير مثبت"
    exit 1
fi

# التحقق من وجود التبعيات
echo "3. فحص التبعيات..."
if [ -d "node_modules" ]; then
    echo "✅ التبعيات مثبتة"
else
    echo "⚠️ التبعيات غير مثبتة - قم بتشغيل npm install"
    echo "تثبيت التبعيات الآن..."
    npm install
    if [ $? -eq 0 ]; then
        echo "✅ تم تثبيت التبعيات بنجاح"
    else
        echo "❌ فشل في تثبيت التبعيات"
        exit 1
    fi
fi

# التحقق من ملف .env
echo "4. فحص ملف البيئة..."
if [ -f ".env" ]; then
    echo "✅ ملف .env موجود"
else
    echo "⚠️ ملف .env غير موجود - نسخ من .env.example"
    if [ -f ".env.example" ]; then
        cp .env.example .env
        echo "✅ تم نسخ ملف .env.example إلى .env"
        echo "⚠️ يرجى تحرير ملف .env وإدخال البيانات الصحيحة"
    else
        echo "❌ ملف .env.example غير موجود"
        exit 1
    fi
fi

# التحقق من ملفات routes
echo "5. فحص ملفات API..."
routes=(
    "routes/auth.js"
    "routes/dashboard.js"
    "routes/ads.js"
    "routes/requests.js"
    "routes/matches.js"
    "routes/sources.js"
    "routes/automation.js"
    "routes/wordpress.js"
    "routes/whatsapp.js"
    "routes/telegram.js"
    "routes/ai.js"
    "routes/filters.js"
    "routes/settings.js"
    "routes/statistics.js"
    "routes/notifications.js"
    "routes/backup.js"
)

all_routes_exist=true
for route in "${routes[@]}"; do
    if [ -f "$route" ]; then
        echo "✅ $route"
    else
        echo "❌ $route مفقود"
        all_routes_exist=false
    fi
done

if [ "$all_routes_exist" = false ]; then
    echo "❌ بعض ملفات routes مفقودة"
    exit 1
fi

# التحقق من ملفات services
echo "6. فحص ملفات الخدمات..."
services=(
    "services/databaseService.js"
    "services/redisService.js"
    "services/whatsappService.js"
    "services/aiService.js"
    "services/filtersService.js"
    "services/automationService.js"
    "services/wordpressService.js"
    "services/telegramService.js"
    "services/notificationsService.js"
)

all_services_exist=true
for service in "${services[@]}"; do
    if [ -f "$service" ]; then
        echo "✅ $service"
    else
        echo "❌ $service مفقود"
        all_services_exist=false
    fi
done

if [ "$all_services_exist" = false ]; then
    echo "❌ بعض ملفات services مفقودة"
    exit 1
fi

# التحقق من ملف server.js
echo "7. فحص ملف الخادم..."
if [ -f "server.js" ]; then
    echo "✅ server.js موجود"
else
    echo "❌ server.js مفقود"
    exit 1
fi

# التحقق من ملف database schema
echo "8. فحص مخطط قاعدة البيانات..."
if [ -f "database/schema.sql" ]; then
    echo "✅ database/schema.sql موجود"
else
    echo "❌ database/schema.sql مفقود"
    exit 1
fi

# التحقق من ملفات الواجهة
echo "9. فحص ملفات الواجهة..."
frontend_files=(
    "views/index.html"
    "views/dashboard.html"
    "public/css/style.css"
    "public/js/dashboard.js"
)

all_frontend_exist=true
for file in "${frontend_files[@]}"; do
    if [ -f "$file" ]; then
        echo "✅ $file"
    else
        echo "❌ $file مفقود"
        all_frontend_exist=false
    fi
done

if [ "$all_frontend_exist" = false ]; then
    echo "❌ بعض ملفات الواجهة مفقودة"
    exit 1
fi

echo
echo "======================================"
echo "✅ جميع الملفات موجودة ومكتملة"
echo "======================================"
echo
echo "الخطوات التالية:"
echo "1. تأكد من تشغيل PostgreSQL"
echo "2. تحقق من ملف .env وأدخل البيانات الصحيحة"
echo "3. شغل: npm run setup-db"
echo "4. شغل: npm run start:win"
echo "5. افتح المتصفح: http://localhost:3000"
echo
echo "ملفات التحكم على Windows:"
echo "- start.bat: تشغيل بسيط"
echo "- control.bat: لوحة تحكم تفاعلية"
echo
echo "✅ النظام جاهز للتشغيل!"