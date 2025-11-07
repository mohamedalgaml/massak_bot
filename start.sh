#!/bin/bash

echo "🚀 بدء تشغيل نظام أتمتة الإعلانات العقارية"
echo "=============================================="

if [ ! -f ".env" ]; then
    echo "⚠️  ملف .env غير موجود. يتم إنشاؤه من .env.example..."
    cp .env.example .env
    echo "📝 يرجى تحديث ملف .env بالمعلومات الصحيحة"
    echo "   - قاعدة البيانات (DB_HOST, DB_NAME, DB_USER, DB_PASSWORD)"
    echo "   - مفاتيح API (GOOGLE_API_KEY, TELEGRAM_BOT_TOKEN)"
    echo "   - إعدادات الأمان (JWT_SECRET, SESSION_SECRET)"
    echo ""
    echo "❌ تم الإيقاف. يرجى تحديث ملف .env ثم إعادة التشغيل"
    exit 1
fi

echo "📦 تثبيت التبعيات..."
if command -v npm &> /dev/null; then
    npm install
else
    echo "❌ npm غير متوفر. يرجى تثبيت Node.js و npm"
    exit 1
fi

if [ $? -ne 0 ]; then
    echo "❌ فشل في تثبيت التبعيات"
    exit 1
fi

echo "🗄️  إعداد قاعدة البيانات..."
node scripts/setup-database.js

if [ $? -ne 0 ]; then
    echo "❌ فشل في إعداد قاعدة البيانات"
    exit 1
fi

echo "📊 تشغيل النظام..."
echo ""
echo "🌐 الخادم سيعمل على: http://localhost:3000"
echo "📱 لوحة التحكم: http://localhost:3000/dashboard"
echo "📖 API: http://localhost:3000/api"
echo ""
echo "⚡ اضغط Ctrl+C للإيقاف"
echo ""

npm start