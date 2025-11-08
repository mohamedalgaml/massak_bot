@echo off
chcp 65001 >nul
color 0A
title نظام أتمتة العقارات - إعداد شامل

echo ========================================
echo   نظام أتمتة العقارات - إعداد شامل
echo   Real Estate Automation System Setup
echo ========================================
echo.

echo [1/8] فحص Node.js...
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Node.js غير مثبت
    echo يرجى تحميل وتثبيت Node.js من: https://nodejs.org
    echo الإصدار المطلوب: 18+ 
    pause
    exit /b 1
)
echo ✅ Node.js متوفر
node --version

echo.
echo [2/8] فحص npm...
npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ npm غير متوفر
    pause
    exit /b 1
)
echo ✅ npm متوفر
npm --version

echo.
echo [3/8] تنظيف cache...
npm cache clean --force >nul 2>&1
echo ✅ تم تنظيف cache

echo.
echo [4/8] تثبيت التبعيات...
echo جاري تثبيت التبعيات... هذا قد يستغرق عدة دقائق
npm install --no-audit --no-fund --legacy-peer-deps
if %errorlevel% neq 0 (
    echo.
    echo ❌ فشل في تثبيت التبعيات
    echo جاري المحاولة مع خيارات بديلة...
    npm install --force --no-audit --no-fund
    if %errorlevel% neq 0 (
        echo ❌ فشل نهائي في تثبيت التبعيات
        echo يرجى تشغيل الأمر يدوياً: npm install --force
        pause
        exit /b 1
    )
)
echo ✅ تم تثبيت التبعيات بنجاح

echo.
echo [5/8] فحص قاعدة البيانات...
echo إنشاء قاعدة البيانات...
createdb realestate_automation 2>nul || echo قاعدة البيانات موجودة بالفعل
echo ✅ قاعدة البيانات جاهزة

echo.
echo [6/8] إعداد الجداول...
node scripts/setup-database.js
if %errorlevel% neq 0 (
    echo ❌ فشل في إعداد الجداول
    echo يرجى التأكد من تشغيل PostgreSQL
    pause
    exit /b 1
)
echo ✅ تم إعداد الجداول بنجاح

echo.
echo [7/8] إضافة البيانات التجريبية...
node scripts/seed-data.js
if %errorlevel% neq 0 (
    echo ⚠️ تحذير: فشل في إضافة البيانات التجريبية
) else (
    echo ✅ تم إضافة البيانات التجريبية
)

echo.
echo [8/8] التحقق من النظام...
echo تشغيل اختبار سريع...
node test-system.js
if %errorlevel% neq 0 (
    echo ⚠️ تحذير: فشل في الاختبار السريع
) else (
    echo ✅ النظام يعمل بشكل صحيح
)

echo.
echo ========================================
echo           🎉 تم الإعداد بنجاح! 🎉
echo ========================================
echo.
echo بيانات الدخول التجريبية:
echo   📧 admin@demo.com     كلمة المرور: admin123
echo   📧 editor@demo.com    كلمة المرور: editor123
echo   📧 author@demo.com    كلمة المرور: author123
echo   📧 user@demo.com      كلمة المرور: user123
echo.
echo للبدء:
echo   npm start           - تشغيل الخادم
echo   npm run dev         - وضع التطوير
echo   npm run start:win   - تشغيل Windows
echo.
echo لوحة التحكم: http://localhost:3000
echo.
pause