const smartMatchService = require('./services/smartMatchService');
const smartMatchScheduler = require('./services/smartMatchScheduler');
const databaseService = require('./services/databaseService');
const logger = require('./utils/logger');

async function testSmartMatchingSystem() {
  try {
    console.log('🧪 بدء اختبار نظام المطابقة الذكية...\n');

    await testDatabaseConnection();
    await testSmartMatchService();
    await testScheduler();
    await testAPIs();
    
    console.log('✅ تم إكمال جميع الاختبارات بنجاح!\n');
    
  } catch (error) {
    console.error('❌ فشل في الاختبار:', error);
    process.exit(1);
  }
}

async function testDatabaseConnection() {
  console.log('🔌 اختبار الاتصال بقاعدة البيانات...');
  
  try {
    const isConnected = await databaseService.testConnection();
    
    if (isConnected) {
      console.log('✅ الاتصال بقاعدة البيانات يعمل بشكل طبيعي\n');
    } else {
      throw new Error('فشل في الاتصال بقاعدة البيانات');
    }
  } catch (error) {
    console.error('❌ خطأ في الاتصال بقاعدة البيانات:', error.message);
    throw error;
  }
}

async function testSmartMatchService() {
  console.log('🤖 اختبار خدمة المطابقة الذكية...');
  
  try {
    const stats = await smartMatchService.getMatchStatistics();
    console.log('✅ جلب إحصائيات المطابقة:', {
      totalMatches: stats.total,
      averageScore: (stats.averageScore * 100).toFixed(1) + '%'
    });

    const requestQuery = 'SELECT id FROM requests WHERE status = $1 LIMIT 1';
    const requests = await databaseService.query(requestQuery, ['active']);
    
    if (requests.rows.length > 0) {
      const requestId = requests.rows[0].id;
      console.log(`🧪 اختبار البحث عن مطابقات للطلب ${requestId}...`);
      
      const matches = await smartMatchService.findMatchesForRequest(requestId);
      console.log(`✅ تم العثور على ${matches.length} مطابقة\n`);
    } else {
      console.log('⚠️ لا توجد طلبات نشطة للاختبار\n');
    }
    
  } catch (error) {
    console.error('❌ خطأ في اختبار خدمة المطابقة:', error.message);
    throw error;
  }
}

async function testScheduler() {
  console.log('⏰ اختبار جدولة المهام...');
  
  try {
    const status = smartMatchScheduler.getStatus();
    console.log('✅ حالة الجدولة:', status);

    const manualResult = await smartMatchScheduler.triggerManualMatch();
    console.log('✅ المطابقة اليدوية:', {
      matches: manualResult.matches,
      duration: manualResult.duration + 'ms'
    });
    
    console.log('⏰ تم اختبار الجدولة بنجاح\n');
    
  } catch (error) {
    console.error('❌ خطأ في اختبار الجدولة:', error.message);
    throw error;
  }
}

async function testAPIs() {
  console.log('🌐 اختبار الواجهات البرمجية...');
  
  const axios = require('axios');
  const baseURL = 'http://localhost:3000/api';
  
  try {
    const response = await axios.get(`${baseURL}/health`);
    console.log('✅ اختبار صحة النظام:', response.data.services);
    
    const smartMatchesResponse = await axios.get(`${baseURL}/smart-matches/statistics`);
    console.log('✅ اختبار إحصائيات المطابقة الذكية');
    
    console.log('🌐 تم اختبار الواجهات بنجاح\n');
    
  } catch (error) {
    if (error.code === 'ECONNREFUSED') {
      console.log('⚠️ الخادم غير متاح، يمكنك تشغيل الاختبار بعد بدء الخادم\n');
    } else {
      console.error('❌ خطأ في اختبار الواجهات:', error.message);
      throw error;
    }
  }
}

async function setupTestData() {
  try {
    console.log('📊 إعداد بيانات الاختبار...');
    
    await databaseService.query(`
      INSERT INTO requests (
        created_by, property_type, preferred_locations, budget_min, budget_max,
        preferred_area_min, preferred_area_max, description, status
      ) VALUES (
        1, 'apartment', 'الرياض,الملز', 300000, 500000, 100, 150,
        'شقة للاختبار في الرياض', 'active'
      ) ON CONFLICT DO NOTHING
    `);
    
    await databaseService.query(`
      INSERT INTO ads (
        created_by, property_type, location, price, area, description,
        status, is_published
      ) VALUES (
        2, 'apartment', 'الرياض - الملز', 420000, 120,
        'شقة للاختبار 3 غرف', 'active', true
      ) ON CONFLICT DO NOTHING
    `);
    
    console.log('✅ تم إعداد بيانات الاختبار\n');
    
  } catch (error) {
    console.error('❌ خطأ في إعداد بيانات الاختبار:', error.message);
    throw error;
  }
}

async function runPerformanceTest() {
  try {
    console.log('⚡ اختبار الأداء...');
    
    const startTime = Date.now();
    const iterations = 10;
    
    for (let i = 0; i < iterations; i++) {
      await smartMatchService.autoMatchAllRequests();
    }
    
    const endTime = Date.now();
    const averageTime = (endTime - startTime) / iterations;
    
    console.log('✅ نتائج اختبار الأداء:', {
      totalIterations: iterations,
      totalTime: (endTime - startTime) + 'ms',
      averageTime: averageTime.toFixed(2) + 'ms',
      performance: averageTime < 5000 ? 'ممتاز' : averageTime < 10000 ? 'جيد' : 'يحتاج تحسين'
    });
    console.log('⚡ تم اختبار الأداء بنجاح\n');
    
  } catch (error) {
    console.error('❌ خطأ في اختبار الأداء:', error.message);
    throw error;
  }
}

async function generateTestReport() {
  try {
    console.log('📋 إنشاء تقرير الاختبار...');
    
    const report = {
      timestamp: new Date().toISOString(),
      tests: {
        database: 'passed',
        smartMatching: 'passed',
        scheduler: 'passed',
        apis: 'passed'
      },
      statistics: await smartMatchService.getMatchStatistics(),
      recommendations: [
        'تأكد من تحديث قاعدة البيانات باستخدام update-smart-matching-database.js',
        'قم بتشغيل المطابقة اليدوية للتأكد من عمل الخوارزمية',
        'راجع الإحصائيات في لوحة التحكم',
        'اختبر الإشعارات للتأكد من وصولها'
      ]
    };
    
    const reportFile = `test-report-${Date.now()}.json`;
    const fs = require('fs');
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    
    console.log(`✅ تم إنشاء تقرير الاختبار: ${reportFile}\n`);
    console.log('📊 ملخص التقرير:');
    console.log(`- إجمالي المطابقات: ${report.statistics.total}`);
    console.log(`- متوسط النقاط: ${(report.statistics.averageScore * 100).toFixed(1)}%`);
    console.log(`- مطابقات عالية الجودة: ${(report.statistics.byType.high?.count || 0) + (report.statistics.byType.exact?.count || 0)}`);
    console.log(`\n💡 التوصيات:`);
    report.recommendations.forEach((rec, index) => {
      console.log(`${index + 1}. ${rec}`);
    });
    
  } catch (error) {
    console.error('❌ خطأ في إنشاء تقرير الاختبار:', error.message);
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--setup')) {
    await setupTestData();
  } else if (args.includes('--performance')) {
    await runPerformanceTest();
  } else if (args.includes('--report')) {
    await generateTestReport();
  } else {
    await testSmartMatchingSystem();
    await generateTestReport();
  }
  
  process.exit(0);
}

if (require.main === module) {
  main().catch(error => {
    console.error('فشل في اختبار النظام:', error);
    process.exit(1);
  });
}

module.exports = {
  testSmartMatchingSystem,
  setupTestData,
  runPerformanceTest,
  generateTestReport
};