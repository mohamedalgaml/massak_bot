@echo off
title Real Estate Automation System

:menu
cls
echo ========================================
echo   نظام أتمتة العقارات - لوحة التحكم
echo ========================================
echo.
echo 1. تشغيل النظام
echo 2. تثبيت التبعيات
echo 3. إعداد قاعدة البيانات
echo 4. عرض حالة النظام
echo 5. فتح المتصفح (localhost:3000)
echo 6. إيقاف النظام
echo 0. خروج
echo.
set /p choice=اختر رقماً (0-6): 

if "%choice%"=="1" goto start_system
if "%choice%"=="2" goto install_deps
if "%choice%"=="3" goto setup_db
if "%choice%"=="4" goto check_status
if "%choice%"=="5" goto open_browser
if "%choice%"=="6" goto stop_system
if "%choice%"=="0" goto exit
goto menu

:start_system
echo.
echo بدء تشغيل النظام...
if not exist "node_modules" (
    echo تثبيت التبعيات أولاً...
    npm install
)
echo النظام يعمل على http://localhost:3000
echo اضغط Ctrl+C لإيقاف النظام
echo.
node server.js
pause
goto menu

:install_deps
echo.
echo تثبيت التبعيات...
npm install
echo تم الانتهاء من التثبيت
pause
goto menu

:setup_db
echo.
echo إعداد قاعدة البيانات...
npm run setup-db
pause
goto menu

:check_status
echo.
echo فحص حالة النظام...
echo Node.js: 
node --version 2>nul
if %errorlevel% neq 0 (
    echo غير مثبت
) else (
    echo مثبت
)

echo PostgreSQL:
psql --version 2>nul
if %errorlevel% neq 0 (
    echo غير مثبت أو غير في PATH
) else (
    echo مثبت
)

echo التبعيات:
if exist "node_modules" (
    echo متوفرة
) else (
    echo غير مثبتة
)

echo الملف البيئي:
if exist ".env" (
    echo موجود
) else (
    echo غير موجود - انسخ .env.example إلى .env
)
pause
goto menu

:open_browser
echo.
echo فتح المتصفح...
start http://localhost:3000
goto menu

:stop_system
echo.
echo لإيقاف النظام، اضغط Ctrl+C في نافذة النظام
echo أو قم بإغلاق النافذة
pause
goto menu

:exit
echo.
echo شكراً لاستخدام نظام أتمتة العقارات
pause
exit