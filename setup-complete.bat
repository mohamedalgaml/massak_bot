@echo off
title إعداد نظام أتمتة العقارات - إعداد كامل
color 0A

echo ==============================================
echo     نظام أتمتة العقارات - إعداد شامل
echo ==============================================
echo.

echo [1/6] فحص Node.js...
node --version
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Node.js غير مثبت
    echo قم بتثبيت Node.js من: https://nodejs.org
    pause
    exit /b 1
)
echo ✅ Node.js متوفر
echo.

echo [2/6] تثبيت التبعيات...
echo جاري تثبيت جميع الحزم المطلوبة...
npm install --legacy-peer-deps
if %ERRORLEVEL% NEQ 0 (
    echo ❌ فشل في تثبيت التبعيات
    echo جاري المحاولة مع صلاحيات المدير...
    npm install --force
    if %ERRORLEVEL% NEQ 0 (
        echo ❌ فشل نهائي في التثبيت
        pause
        exit /b 1
    )
)
echo ✅ تم تثبيت التبعيات بنجاح
echo.

echo [3/6] فحص PostgreSQL...
where psql
if %ERRORLEVEL% NEQ 0 (
    echo ❌ PostgreSQL غير مثبت
    echo قم بتثبيت PostgreSQL من: https://www.postgresql.org/download/
    pause
    exit /b 1
)
echo ✅ PostgreSQL متوفر
echo.

echo [4/6] إعداد قاعدة البيانات...
echo جاري الاتصال بقاعدة البيانات...
npm run setup-db
if %ERRORLEVEL% NEQ 0 (
    echo ⚠️  لم يتم إعداد قاعدة البيانات
    echo تأكد من تشغيل PostgreSQL وتوفر كلمة المرور الصحيحة
    echo يمكنك تشغيل الأمر يدوياً لاحقاً: npm run setup-db
) else (
    echo ✅ تم إعداد قاعدة البيانات بنجاح
)
echo.

echo [5/6] فحص ملفات النظام...
if exist ".env" (
    echo ✅ ملف الإعدادات موجود
) else (
    echo ⚠️  ملف .env غير موجود - سيتم إنشاؤه من القالب
)

if exist "server.js" (
    echo ✅ ملف الخادم موجود
) else (
    echo ❌ ملف server.js مفقود
)
echo.

echo [6/6] اختبار النظام...
echo جاري اختبار تحميل النظام...
node -e "require('./server')" 2>nul
if %ERRORLEVEL% EQU 0 (
    echo ✅ النظام يعمل بشكل صحيح
) else (
    echo ⚠️  قد تكون هناك مشاكل في الإعدادات
)
echo.

echo ==============================================
echo                 تم الانتهاء!
echo ==============================================
echo.
echo خطوات التشغيل:
echo 1. تأكد من تشغيل PostgreSQL
echo 2. تأكد من صحة ملف .env
echo 3. شغل: npm start
echo أو انقر مرتين على: start-quick.bat
echo.
echo للوصول للوحة التحكم:
echo http://localhost:3000
echo.
echo للاستفسارات، راجع الملفات:
echo - READY_TO_RUN.md
echo - WINDOWS_DETAILED_SETUP.md
echo.
pause