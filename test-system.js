/**
 * اختبار النظام - System Test Script
 * 
 * @author MiniMax Agent
 * @version 1.0.0
 */

const express = require('express');
const path = require('path');
const fs = require('fs').promises;

class SystemTester {
  constructor() {
    this.testResults = {
      passed: 0,
      failed: 0,
      warnings: 0,
      tests: []
    };
  }

  /**
   * تشغيل جميع الاختبارات
   */
  async runAllTests() {
    console.log('🧪 بدء اختبار النظام...');
    console.log('======================================');

    try {
      // اختبار الملفات
      await this.testFiles();
      
      // اختبار البيئة
      await this.testEnvironment();
      
      // اختبار قاعدة البيانات
      await this.testDatabase();
      
      // اختبار التبعيات
      await this.testDependencies();
      
      // اختبار الخدمات
      await this.testServices();
      
      // اختبار الواجهة
      await this.testFrontend();
      
      // عرض النتائج
      this.displayResults();

    } catch (error) {
      console.error('❌ خطأ في تشغيل الاختبارات:', error.message);
    }
  }

  /**
   * اختبار وجود الملفات الأساسية
   */
  async testFiles() {
    console.log('📁 اختبار الملفات الأساسية...');
    
    const requiredFiles = [
      'server.js',
      'package.json',
      '.env',
      'database/schema-with-permissions.sql',
      'services/databaseService.js',
      'services/permissionService.js',
      'middleware/auth.js',
      'routes/auth.js',
      'views/dashboard.html',
      'views/login.html'
    ];

    for (const file of requiredFiles) {
      try {
        await fs.access(path.join(__dirname, '..', file));
        this.addTestResult('file', file, 'passed');
        console.log(`  ✅ ${file}`);
      } catch (error) {
        this.addTestResult('file', file, 'failed', 'الملف مفقود');
        console.log(`  ❌ ${file} - مفقود`);
      }
    }
  }

  /**
   * اختبار متغيرات البيئة
   */
  async testEnvironment() {
    console.log('🌍 اختبار متغيرات البيئة...');
    
    const requiredEnvVars = [
      'DB_HOST',
      'DB_PORT', 
      'DB_NAME',
      'DB_USER',
      'JWT_SECRET',
      'SESSION_SECRET'
    ];

    for (const envVar of requiredEnvVars) {
      const value = process.env[envVar];
      if (value && value.trim() !== '') {
        this.addTestResult('env', envVar, 'passed');
        console.log(`  ✅ ${envVar}: ${value.substring(0, 20)}...`);
      } else {
        this.addTestResult('env', envVar, 'failed', 'غير محدد');
        console.log(`  ❌ ${envVar} - غير محدد`);
      }
    }

    // فحص مفاتيح API
    const apiKeys = ['GOOGLE_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3'];
    for (const apiKey of apiKeys) {
      const value = process.env[apiKey];
      if (value && value.length > 20) {
        this.addTestResult('api', apiKey, 'passed');
        console.log(`  ✅ ${apiKey}: متوفر`);
      } else {
        this.addTestResult('api', apiKey, 'warning', 'مفتاح API غير محدد أو قصير');
        console.log(`  ⚠️ ${apiKey} - مفتاح API غير محدد`);
      }
    }
  }

  /**
   * اختبار قاعدة البيانات
   */
  async testDatabase() {
    console.log('🗄️ اختبار قاعدة البيانات...');
    
    try {
      const { Pool } = require('pg');
      const pool = new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || 'realestate_automation',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '1234',
        timeout: 5000
      });

      // اختبار الاتصال
      await pool.query('SELECT NOW()');
      this.addTestResult('database', 'connection', 'passed');
      console.log('  ✅ الاتصال بقاعدة البيانات');

      // اختبار وجود الجداول الأساسية
      const tables = ['users', 'roles', 'permissions', 'ads', 'requests', 'matches'];
      
      for (const table of tables) {
        try {
          const result = await pool.query(`SELECT 1 FROM ${table} LIMIT 1`);
          this.addTestResult('database', `table_${table}`, 'passed');
          console.log(`  ✅ جدول ${table} موجود`);
        } catch (error) {
          this.addTestResult('database', `table_${table}`, 'failed', 'الجدول غير موجود');
          console.log(`  ❌ جدول ${table} - غير موجود`);
        }
      }

      // اختبار المستخدمين التجريبيين
      try {
        const result = await pool.query("SELECT COUNT(*) FROM users WHERE email LIKE '%@demo.com'");
        const count = parseInt(result.rows[0].count);
        if (count >= 4) {
          this.addTestResult('database', 'demo_users', 'passed');
          console.log('  ✅ المستخدمون التجريبيون موجودون');
        } else {
          this.addTestResult('database', 'demo_users', 'warning', `فقط ${count} مستخدم تجريبي`);
          console.log(`  ⚠️ المستخدمون التجريبيون - ${count} مستخدم فقط`);
        }
      } catch (error) {
        this.addTestResult('database', 'demo_users', 'failed', 'خطأ في جلب المستخدمين');
        console.log('  ❌ المستخدمون التجريبيون - خطأ في جلب البيانات');
      }

      await pool.end();

    } catch (error) {
      this.addTestResult('database', 'connection', 'failed', error.message);
      console.log(`  ❌ فشل الاتصال بقاعدة البيانات: ${error.message}`);
    }
  }

  /**
   * اختبار التبعيات
   */
  async testDependencies() {
    console.log('📦 اختبار التبعيات...');
    
    const requiredPackages = [
      'express',
      'pg',
      'bcryptjs',
      'jsonwebtoken',
      'dotenv',
      'cors',
      'helmet',
      'winston'
    ];

    for (const packageName of requiredPackages) {
      try {
        require(packageName);
        this.addTestResult('package', packageName, 'passed');
        console.log(`  ✅ ${packageName}`);
      } catch (error) {
        this.addTestResult('package', packageName, 'failed', 'التبعية غير مثبتة');
        console.log(`  ❌ ${packageName} - غير مثبت`);
      }
    }

    // اختبار التبعيات الاختيارية
    const optionalPackages = [
      '@google/generative-ai',
      '@whiskeysockets/baileys',
      'socket.io',
      'redis'
    ];

    for (const packageName of optionalPackages) {
      try {
        require(packageName);
        this.addTestResult('package', packageName, 'passed');
        console.log(`  ✅ ${packageName} (اختياري)`);
      } catch (error) {
        this.addTestResult('package', packageName, 'warning', 'التبعية الاختيارية غير مثبتة');
        console.log(`  ⚠️ ${packageName} - اختياري وغير مثبت`);
      }
    }
  }

  /**
   * اختبار الخدمات
   */
  async testServices() {
    console.log('🔧 اختبار الخدمات...');
    
    const services = [
      'databaseService',
      'permissionService',
      'whatsappService',
      'aiService',
      'automationService',
      'wordpressService'
    ];

    for (const service of services) {
      try {
        const ServiceClass = require(`../services/${service}.js`);
        this.addTestResult('service', service, 'passed');
        console.log(`  ✅ ${service}`);
      } catch (error) {
        this.addTestResult('service', service, 'failed', error.message);
        console.log(`  ❌ ${service} - ${error.message}`);
      }
    }
  }

  /**
   * اختبار الواجهة
   */
  async testFrontend() {
    console.log('🎨 اختبار الواجهة...');
    
    const frontendFiles = [
      'views/dashboard.html',
      'views/login.html',
      'views/register.html',
      'views/index.html'
    ];

    for (const file of frontendFiles) {
      try {
        const filePath = path.join(__dirname, '..', file);
        const content = await fs.readFile(filePath, 'utf8');
        
        // فحص وجود العناصر الأساسية
        if (content.includes('<html') && content.includes('</html>')) {
          this.addTestResult('frontend', file, 'passed');
          console.log(`  ✅ ${file}`);
        } else {
          this.addTestResult('frontend', file, 'failed', 'ملف HTML غير صحيح');
          console.log(`  ❌ ${file} - ملف HTML غير صحيح`);
        }
      } catch (error) {
        this.addTestResult('frontend', file, 'failed', 'الملف غير موجود');
        console.log(`  ❌ ${file} - غير موجود`);
      }
    }
  }

  /**
   * إضافة نتيجة اختبار
   */
  addTestResult(category, name, status, message = '') {
    this.testResults.tests.push({
      category,
      name,
      status,
      message
    });

    if (status === 'passed') {
      this.testResults.passed++;
    } else if (status === 'failed') {
      this.testResults.failed++;
    } else {
      this.testResults.warnings++;
    }
  }

  /**
   * عرض النتائج النهائية
   */
  displayResults() {
    console.log('\n======================================');
    console.log('📊 نتائج الاختبار النهائي');
    console.log('======================================');
    
    console.log(`✅ نجح: ${this.testResults.passed}`);
    console.log(`❌ فشل: ${this.testResults.failed}`);
    console.log(`⚠️ تحذيرات: ${this.testResults.warnings}`);
    console.log(`📋 إجمالي الاختبارات: ${this.testResults.tests.length}`);

    // تقييم عام
    const successRate = (this.testResults.passed / this.testResults.tests.length * 100).toFixed(1);
    console.log(`\n🎯 معدل النجاح: ${successRate}%`);

    if (this.testResults.failed === 0) {
      console.log('\n🎉 النظام جاهز للتشغيل!');
      console.log('يمكنك بدء النظام بالأمر: npm start');
    } else if (this.testResults.failed <= 2) {
      console.log('\n⚠️ النظام شبه جاهز - يحتاج إصلاحات بسيطة');
    } else {
      console.log('\n❌ النظام يحتاج إصلاحات قبل التشغيل');
    }

    // تفاصيل الأخطاء
    const failedTests = this.testResults.tests.filter(test => test.status === 'failed');
    if (failedTests.length > 0) {
      console.log('\n🚨 الأخطاء التي تحتاج إصلاح:');
      failedTests.forEach(test => {
        console.log(`  - ${test.category}: ${test.name} - ${test.message}`);
      });
    }

    console.log('======================================\n');
  }
}

// تشغيل الاختبار
if (require.main === module) {
  const tester = new SystemTester();
  tester.runAllTests();
}

module.exports = SystemTester;
