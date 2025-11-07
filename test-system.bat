@echo off
title اختبار نظام أتمتة العقارات

echo ======================================
echo      اختبار نظام أتمتة العقارات
echo ======================================
echo.

REM التحقق من وجود Node.js
echo 1. فحص Node.js...
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Node.js غير مثبت
    echo يرجى تحميل وتثبيت Node.js من: https://nodejs.org/
    pause
    exit /b 1
) else (
    for /f "tokens=*" %%i in ('node --version') do echo ✅ Node.js متوفر: %%i
)

REM التحقق من وجود npm
echo 2. فحص npm...
npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ npm غير مثبت
    pause
    exit /b 1
) else (
    for /f "tokens=*" %%i in ('npm --version') do echo ✅ npm متوفر: %%i
)

REM التحقق من وجود التبعيات
echo 3. فحص التبعيات...
if exist "node_modules" (
    echo ✅ التبعيات مثبتة
) else (
    echo ⚠️ التبعيات غير مثبتة - تثبيت التبعيات الآن...
    npm install
    if %errorlevel% neq 0 (
        echo ❌ فشل في تثبيت التبعيات
        pause
        exit /b 1
    ) else (
        echo ✅ تم تثبيت التبعيات بنجاح
    )
)

REM التحقق من ملف .env
echo 4. فحص ملف البيئة...
if exist ".env" (
    echo ✅ ملف .env موجود
) else (
    echo ⚠️ ملف .env غير موجود - نسخ من .env.example
    if exist ".env.example" (
        copy .env.example .env >nul
        echo ✅ تم نسخ ملف .env.example إلى .env
        echo ⚠️ يرجى تحرير ملف .env وإدخال البيانات الصحيحة
    ) else (
        echo ❌ ملف .env.example غير موجود
        pause
        exit /b 1
    )
)

REM التحقق من ملفات routes
echo 5. فحص ملفات API...
set routes_found=0
set routes_total=0

for %%r in (routes\auth.js routes\dashboard.js routes\ads.js routes\requests.js routes\matches.js routes\sources.js routes\automation.js routes\wordpress.js routes\whatsapp.js routes\telegram.js routes\ai.js routes\filters.js routes\settings.js routes\statistics.js routes\notifications.js routes\backup.js) do (
    set /a routes_total+=1
    if exist "%%r" (
        echo ✅ %%r
        set /a routes_found+=1
    ) else (
        echo ❌ %%r مفقود
    )
)

if %routes_found% neq %routes_total% (
    echo ❌ بعض ملفات routes مفقودة
    pause
    exit /b 1
)

REM التحقق من ملفات services
echo 6. فحص ملفات الخدمات...
set services_found=0
set services_total=0

for %%s in (services\databaseService.js services\redisService.js services\whatsappService.js services\aiService.js services\filtersService.js services\automationService.js services\wordpressService.js services\telegramService.js services\notificationsService.js) do (
    set /a services_total+=1
    if exist "%%s" (
        echo ✅ %%s
        set /a services_found+=1
    ) else (
        echo ❌ %%s مفقود
    )
)

if %services_found% neq %services_total% (
    echo ❌ بعض ملفات services مفقودة
    pause
    exit /b 1
)

REM التحقق من ملف server.js
echo 7. فحص ملف الخادم...
if exist "server.js" (
    echo ✅ server.js موجود
) else (
    echo ❌ server.js مفقود
    pause
    exit /b 1
)

REM التحقق من ملف database schema
echo 8. فحص مخطط قاعدة البيانات...
if exist "database\schema.sql" (
    echo ✅ database\schema.sql موجود
) else (
    echo ❌ database\schema.sql مفقود
    pause
    exit /b 1
)

REM التحقق من ملفات الواجهة
echo 9. فحص ملفات الواجهة...
set frontend_found=0
set frontend_total=0

for %%f in (views\index.html views\dashboard.html public\css\style.css public\js\dashboard.js) do (
    set /a frontend_total+=1
    if exist "%%f" (
        echo ✅ %%f
        set /a frontend_found+=1
    ) else (
        echo ❌ %%f مفقود
    )
)

if %frontend_found% neq %frontend_total% (
    echo ❌ بعض ملفات الواجهة مفقودة
    pause
    exit /b 1
)

echo.
echo ======================================
echo ✅ جميع الملفات موجودة ومكتملة
echo ======================================
echo.
echo الخطوات التالية:
echo 1. تأكد من تشغيل PostgreSQL
echo 2. تحقق من ملف .env وأدخل البيانات الصحيحة
echo 3. شغل: npm run setup-db
echo 4. شغل: npm run start:win
echo 5. افتح المتصفح: http://localhost:3000
echo.
echo ملفات التحكم على Windows:
echo - start.bat: تشغيل بسيط
echo - control.bat: لوحة تحكم تفاعلية
echo.
echo ✅ النظام جاهز للتشغيل!
echo.
pause