@echo off
echo ========================================
echo  نظام أتمتة العقارات - تشغيل سريع
echo ========================================
echo.

echo جاري تشغيل النظام...
echo.

cd /d "%~dp0"

:: تشغيل النظام
npm run start:win

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo ❌ حدث خطأ في تشغيل النظام
    echo تحقق من:
    echo 1. إعداد ملف .env
    echo 2. تشغيل PostgreSQL
    echo 3. صحة نسخة Node.js
    echo.
    pause
) else (
    echo.
    echo ✅ تم تشغيل النظام بنجاح!
    echo افتح المتصفح وانتقل إلى: http://localhost:3000
    echo.
)