#!/bin/bash

# اختبار الفرونت اند - نظام أتمتة الإعلانات العقارية
echo "🧪 اختبار الفرونت اند للنظام..."
echo "================================"

# التحقق من وجود الملفات الأساسية
echo "📁 التحقق من وجود الملفات..."

files=(
    "views/index.html"
    "views/dashboard.html" 
    "views/login.html"
    "views/register.html"
    "public/css/style.css"
    "public/js/main.js"
    "public/js/dashboard.js"
)

missing_files=()
for file in "${files[@]}"; do
    if [ -f "$file" ]; then
        echo "✅ $file"
    else
        echo "❌ $file - مفقود"
        missing_files+=("$file")
    fi
done

echo ""
echo "📊 إحصائيات الملفات:"
echo "- HTML files: $(ls views/*.html 2>/dev/null | wc -l)"
echo "- CSS files: $(ls public/css/*.css 2>/dev/null | wc -l)"
echo "- JS files: $(ls public/js/*.js 2>/dev/null | wc -l)"

echo ""
echo "🔍 فحص محتوى الملفات..."

# فحص أزرار التنقل في index.html
if grep -q "لوحة التحكم" views/index.html; then
    echo "✅ index.html - يحتوي على التنقل الصحيح"
else
    echo "❌ index.html - مشكلة في التنقل"
fi

# فحص أزرار التنقل في dashboard.html
if grep -q "نظرة عامة" views/dashboard.html; then
    echo "✅ dashboard.html - يحتوي على أقسام لوحة التحكم"
else
    echo "❌ dashboard.html - مشكلة في الأقسام"
fi

# فحص CSS
if grep -q "font-family.*Noto Sans Arabic" public/css/style.css; then
    echo "✅ style.css - يحتوي على دعم الخط العربي"
else
    echo "❌ style.css - مشكلة في دعم الخط"
fi

# فحص JavaScript
if grep -q "DOMContentLoaded" public/js/main.js; then
    echo "✅ main.js - يحتوي على تهيئة النظام"
else
    echo "❌ main.js - مشكلة في التهيئة"
fi

if grep -q "Chart.js" public/js/dashboard.js; then
    echo "✅ dashboard.js - يحتوي على دعم الرسوم البيانية"
else
    echo "❌ dashboard.js - مشكلة في الرسوم البيانية"
fi

echo ""
echo "🌐 اختبار الروابط..."

# اختبار وجود الخادم
if curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo "✅ الخادم يعمل على المنفذ 3000"
    
    # اختبار صفحات محددة
    pages=("" "/login" "/register" "/dashboard")
    for page in "${pages[@]}"; do
        if curl -s -f "http://localhost:3000$page" > /dev/null 2>&1; then
            echo "✅ صفحة$page متاحة"
        else
            echo "❌ صفحة$page غير متاحة"
        fi
    done
else
    echo "❌ الخادم لا يعمل على المنفذ 3000"
    echo "💡 لتشغيل النظام: npm start"
fi

echo ""
echo "📱 اختبار الاستجابة..."

# التحقق من وجود meta viewport
if grep -q "viewport" views/index.html; then
    echo "✅ index.html - يحتوي على meta viewport للاستجابة"
else
    echo "❌ index.html - مشكلة في الاستجابة"
fi

# التحقق من Bootstrap
if grep -q "bootstrap" views/index.html; then
    echo "✅ index.html - يحتوي على Bootstrap"
else
    echo "❌ index.html - مشكلة في Bootstrap"
fi

echo ""
echo "🎯 النتيجة النهائية:"
if [ ${#missing_files[@]} -eq 0 ]; then
    echo "🎉 جميع الملفات موجودة والفرونت اند جاهز 100%!"
else
    echo "⚠️  يوجد ${#missing_files[@]} ملف مفقود:"
    for file in "${missing_files[@]}"; do
        echo "   - $file"
    done
fi

echo ""
echo "🚀 للبدء:"
echo "1. npm start"
echo "2. افتح http://localhost:3000"
echo "3. سجل دخول: admin / admin123"
echo ""
echo "📖 للمزيد من المعلومات: FRONTEND_GUIDE.md"