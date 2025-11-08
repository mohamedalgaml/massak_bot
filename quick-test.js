/**
 * اختبار سريع للتأكد من أن النظام يعمل
 * Quick Test to Verify System Works
 */

console.log('🧪 اختبار سريع للنظام...');
console.log('======================================');

// اختبار المتطلبات الأساسية
const tests = [];

// اختبار 1: Node.js
try {
  const nodeVersion = process.version;
  console.log(`✅ Node.js: ${nodeVersion}`);
  tests.push({ name: 'Node.js', status: 'passed' });
} catch (error) {
  console.log(`❌ Node.js: ${error.message}`);
  tests.push({ name: 'Node.js', status: 'failed' });
}

// اختبار 2: package.json
try {
  const packageJson = require('./package.json');
  console.log(`✅ package.json: ${packageJson.name} v${packageJson.version}`);
  tests.push({ name: 'package.json', status: 'passed' });
} catch (error) {
  console.log(`❌ package.json: ${error.message}`);
  tests.push({ name: 'package.json', status: 'failed' });
}

// اختبار 3: Express
try {
  const express = require('express');
  console.log(`✅ Express: متوفر`);
  tests.push({ name: 'Express', status: 'passed' });
} catch (error) {
  console.log(`❌ Express: ${error.message}`);
  tests.push({ name: 'Express', status: 'failed' });
}

// اختبار 4: قاعدة البيانات
try {
  const { Pool } = require('pg');
  console.log(`✅ PostgreSQL: متوفر`);
  tests.push({ name: 'PostgreSQL', status: 'passed' });
} catch (error) {
  console.log(`❌ PostgreSQL: ${error.message}`);
  tests.push({ name: 'PostgreSQL', status: 'failed' });
}

// اختبار 5: نظام الصلاحيات
try {
  const permissionService = require('./services/permissionService');
  console.log(`✅ نظام الصلاحيات: متوفر`);
  tests.push({ name: 'نظام الصلاحيات', status: 'passed' });
} catch (error) {
  console.log(`❌ نظام الصلاحيات: ${error.message}`);
  tests.push({ name: 'نظام الصلاحيات', status: 'failed' });
}

// اختبار 6: Middleware المصادقة
try {
  const authMiddleware = require('./middleware/auth');
  console.log(`✅ Middleware المصادقة: متوفر`);
  tests.push({ name: 'Middleware المصادقة', status: 'passed' });
} catch (error) {
  console.log(`❌ Middleware المصادقة: ${error.message}`);
  tests.push({ name: 'Middleware المصادقة', status: 'failed' });
}

// اختبار 7: ملفات الواجهة
try {
  const fs = require('fs');
  const views = ['views/dashboard.html', 'views/login.html', 'views/register.html'];
  let viewsExist = true;
  
  for (const view of views) {
    if (!fs.existsSync(view)) {
      viewsExist = false;
      break;
    }
  }
  
  if (viewsExist) {
    console.log(`✅ ملفات الواجهة: ${views.length} ملفات`);
    tests.push({ name: 'ملفات الواجهة', status: 'passed' });
  } else {
    console.log(`❌ ملفات الواجهة: ملفات مفقودة`);
    tests.push({ name: 'ملفات الواجهة', status: 'failed' });
  }
} catch (error) {
  console.log(`❌ ملفات الواجهة: ${error.message}`);
  tests.push({ name: 'ملفات الواجهة', status: 'failed' });
}

// اختبار 8: متغيرات البيئة
try {
  require('dotenv').config();
  const requiredEnvVars = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER'];
  let allEnvVarsExist = true;
  
  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      allEnvVarsExist = false;
      break;
    }
  }
  
  if (allEnvVarsExist) {
    console.log(`✅ متغيرات البيئة: متوفرة`);
    tests.push({ name: 'متغيرات البيئة', status: 'passed' });
  } else {
    console.log(`❌ متغيرات البيئة: مفقودة`);
    tests.push({ name: 'متغيرات البيئة', status: 'failed' });
  }
} catch (error) {
  console.log(`❌ متغيرات البيئة: ${error.message}`);
  tests.push({ name: 'متغيرات البيئة', status: 'failed' });
}

// عرض النتائج
console.log('\n======================================');
console.log('📊 نتائج الاختبار السريع:');
console.log('======================================');

const passed = tests.filter(test => test.status === 'passed').length;
const failed = tests.filter(test => test.status === 'failed').length;
const total = tests.length;

console.log(`✅ نجح: ${passed}`);
console.log(`❌ فشل: ${failed}`);
console.log(`📋 إجمالي: ${total}`);
console.log(`🎯 معدل النجاح: ${(passed/total*100).toFixed(1)}%`);

// التقييم النهائي
if (failed === 0) {
  console.log('\n🎉 النظام جاهز للتشغيل!');
  console.log('يمكنك بدء النظام بالأمر: npm start');
} else if (failed <= 2) {
  console.log('\n⚠️ النظام شبه جاهز');
  console.log('يحتاج إصلاحات بسيطة قبل التشغيل');
} else {
  console.log('\n❌ النظام يحتاج إصلاحات');
  console.log('يرجى تشغيل: setup-complete.bat');
}

console.log('======================================\n');

module.exports = { tests, passed, failed, total };
