@echo off
chcp 65001 >nul
title 🚀 نظام أتمتة العقارات - التشغيل السريع
color 0B

echo ========================================
echo   🚀 نظام أتمتة العقارات - التشغيل السريع
echo   Real Estate Automation System - Quick Start
echo ========================================
echo.

echo [1/3] فحص النظام...
node test-system.js >nul 2>&1
if %errorlevel% neq 0 (
    echo ⚠️ تحذير: فشل في اختبار النظام
    echo جاري المتابعة...
) else (
    echo ✅ النظام جاهز
)

echo.
echo [2/3] بدء تشغيل الخادم...
echo الخادم سيعمل على: http://localhost:3000
echo للوقف: اضغط Ctrl+C
echo.
echo ⏳ بدء التشغيل...
echo.

REM بدء الخادم
node server.js

if %errorlevel% neq 0 (
    echo.
    echo ❌ فشل في تشغيل الخادم
    echo.
    echo حلول مقترحة:
    echo 1. تأكد من تشغيل PostgreSQL
    echo 2. تأكد من صحة ملف .env
    echo 3. شغل: npm run setup-db
    echo 4. جرب: npm install --force
    echo.
    pause
    exit /b 1
)