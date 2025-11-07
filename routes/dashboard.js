const express = require('express');
const { body, query, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');
const whatsappService = require('../services/whatsappService');
const automationService = require('../services/automationService');
const notificationsService = require('../services/notificationsService');

const router = express.Router();

router.get('/stats', async (req, res) => {
  try {
    const stats = await databaseService.getDashboardStats();
    const dailyStats = await databaseService.getDailyStats(7);
    const topCategories = await databaseService.getTopCategories();
    const topLocations = await databaseService.getTopLocations();
    const sourceStats = await databaseService.getSourceStats();

    res.json({
      success: true,
      data: {
        overview: stats,
        dailyStats: dailyStats,
        categories: topCategories,
        locations: topLocations,
        sources: sourceStats
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات لوحة التحكم:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإحصائيات'
    });
  }
});

router.get('/recent-ads', [
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('الحد يجب أن يكون بين 1 و 50'),
  query('status').optional().isIn(['active', 'pending', 'rejected', 'published']).withMessage('حالة غير صحيحة')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const limit = parseInt(req.query.limit) || 10;
    const status = req.query.status;

    const filters = {
      page: 1,
      limit: limit,
      status: status
    };

    const adsResult = await databaseService.getAds(filters);

    res.json({
      success: true,
      data: adsResult.data,
      pagination: {
        page: adsResult.page,
        limit: adsResult.limit,
        total: adsResult.total,
        pages: adsResult.pages
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الإعلانات الحديثة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإعلانات'
    });
  }
});

router.get('/recent-matches', [
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('الحد يجب أن يكون بين 1 و 50'),
  query('status').optional().isIn(['pending', 'accepted', 'rejected']).withMessage('حالة غير صحيحة')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const limit = parseInt(req.query.limit) || 10;
    const status = req.query.status;

    const filters = {
      page: 1,
      limit: limit,
      status: status
    };

    const matchesResult = await databaseService.getMatches(filters);

    res.json({
      success: true,
      data: matchesResult.data,
      pagination: {
        page: matchesResult.page,
        limit: matchesResult.limit,
        total: matchesResult.total,
        pages: matchesResult.pages
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب المطابقات الحديثة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب المطابقات'
    });
  }
});

router.get('/system-status', async (req, res) => {
  try {
    const status = {
      database: databaseService.isConnected,
      whatsapp: whatsappService.isConnected(),
      automation: automationService.isRunning(),
      notifications: notificationsService.isInitialized(),
      services: {
        database: await testDatabase(),
        whatsapp: await testWhatsApp(),
        automation: await testAutomation(),
        notifications: await testNotifications()
      },
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString()
    };

    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    logger.error('خطأ في جلب حالة النظام:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب حالة النظام'
    });
  }
});

router.get('/notifications', [
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('الحد يجب أن يكون بين 1 و 100'),
  query('page').optional().isInt({ min: 1 }).withMessage('رقم الصفحة يجب أن يكون أكبر من 0')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const limit = parseInt(req.query.limit) || 20;
    const page = parseInt(req.query.page) || 1;

    const filters = {
      page: page,
      limit: limit
    };

    const notificationsResult = await notificationsService.getNotifications(filters);

    res.json({
      success: true,
      data: notificationsResult.data,
      pagination: {
        page: notificationsResult.page,
        limit: notificationsResult.limit,
        total: notificationsResult.total,
        pages: notificationsResult.pages
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الإشعارات:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإشعارات'
    });
  }
});

router.get('/automation-jobs', async (req, res) => {
  try {
    const jobs = automationService.getJobs();
    const stats = automationService.getStats();

    res.json({
      success: true,
      data: {
        jobs: jobs,
        stats: stats
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب مهام الأتمتة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب مهام الأتمتة'
    });
  }
});

router.post('/automation/start', async (req, res) => {
  try {
    const result = await automationService.start();
    
    if (result) {
      res.json({
        success: true,
        message: 'تم بدء خدمة الأتمتة بنجاح'
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'فشل في بدء خدمة الأتمتة'
      });
    }
  } catch (error) {
    logger.error('خطأ في بدء خدمة الأتمتة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في بدء خدمة الأتمتة'
    });
  }
});

router.post('/automation/stop', async (req, res) => {
  try {
    automationService.stop();
    
    res.json({
      success: true,
      message: 'تم إيقاف خدمة الأتمتة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في إيقاف خدمة الأتمتة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إيقاف خدمة الأتمتة'
    });
  }
});

router.get('/whatsapp-sessions', async (req, res) => {
  try {
    const sessions = await whatsappService.getSessions();
    const sources = await whatsappService.getSources();

    res.json({
      success: true,
      data: {
        sessions: sessions,
        sources: sources
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب جلسات واتساب:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب جلسات واتساب'
    });
  }
});

router.post('/whatsapp/create-session', [
  body('sessionName')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('اسم الجلسة مطلوب ويجب أن يكون بين 1 و 100 حرف')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { sessionName } = req.body;
    const session = await whatsappService.createSession(sessionName);

    res.json({
      success: true,
      message: 'تم إنشاء جلسة واتساب بنجاح',
      data: {
        sessionName: session.name,
        status: session.isConnected ? 'connected' : 'disconnected',
        qrCode: session.qrCode
      }
    });
  } catch (error) {
    logger.error('خطأ في إنشاء جلسة واتساب:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إنشاء جلسة واتساب'
    });
  }
});

router.post('/whatsapp/send-message', [
  body('sessionName')
    .trim()
    .notEmpty()
    .withMessage('اسم الجلسة مطلوب'),
  body('to')
    .trim()
    .notEmpty()
    .withMessage('رقم المستقبل مطلوب'),
  body('text')
    .trim()
    .notEmpty()
    .withMessage('نص الرسالة مطلوب')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { sessionName, to, text } = req.body;
    const result = await whatsappService.sendMessage(sessionName, to, text);

    res.json({
      success: true,
      message: 'تم إرسال الرسالة بنجاح',
      data: result
    });
  } catch (error) {
    logger.error('خطأ في إرسال رسالة واتساب:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إرسال الرسالة'
    });
  }
});

router.put('/sources/:id/status', [
  body('isActive')
    .isBoolean()
    .withMessage('حالة النشاط يجب أن تكون true أو false'),
  body('autoScrape')
    .optional()
    .isBoolean()
    .withMessage('السحب التلقائي يجب أن يكون true أو false')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { id } = req.params;
    const { isActive, autoScrape } = req.body;

    const source = await whatsappService.updateSourceStatus(id, isActive, autoScrape);

    res.json({
      success: true,
      message: 'تم تحديث حالة المصدر بنجاح',
      data: source
    });
  } catch (error) {
    logger.error('خطأ في تحديث حالة المصدر:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحديث حالة المصدر'
    });
  }
});

router.get('/charts/data', [
  query('period').optional().isIn(['7d', '30d', '90d']).withMessage('فترة زمنية غير صحيحة'),
  query('type').optional().isIn(['ads', 'matches', 'sources', 'requests']).withMessage('نوع الرسم البياني غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const period = req.query.period || '30d';
    const type = req.query.type || 'ads';
    const days = parseInt(period.replace('d', ''));

    const dailyStats = await databaseService.getDailyStats(days);
    const topCategories = await databaseService.getTopCategories();
    const topLocations = await databaseService.getTopLocations();

    let chartData = {};

    switch (type) {
      case 'ads':
        chartData = {
          daily: dailyStats.map(stat => ({
            date: stat.date,
            scraped: stat.ads_scraped || 0,
            approved: stat.ads_approved || 0,
            rejected: stat.ads_rejected || 0
          })),
          categories: topCategories,
          locations: topLocations
        };
        break;

      case 'matches':
        chartData = {
          daily: dailyStats.map(stat => ({
            date: stat.date,
            found: stat.matches_found || 0,
            accepted: stat.matches_accepted || 0
          }))
        };
        break;

      case 'sources':
        chartData = {
          total: dailyStats[0]?.active_sources || 0,
          trend: dailyStats.map(stat => ({
            date: stat.date,
            active: stat.active_sources || 0
          }))
        };
        break;

      case 'requests':
        chartData = {
          daily: dailyStats.map(stat => ({
            date: stat.date,
            created: stat.requests_created || 0
          }))
        };
        break;
    }

    res.json({
      success: true,
      data: chartData
    });
  } catch (error) {
    logger.error('خطأ في جلب بيانات الرسم البياني:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب بيانات الرسم البياني'
    });
  }
});

router.get('/export/data', [
  query('type').optional().isIn(['ads', 'matches', 'sources', 'requests', 'all']).withMessage('نوع البيانات غير صحيح'),
  query('format').optional().isIn(['json', 'csv']).withMessage('تنسيق التصدير غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const type = req.query.type || 'all';
    const format = req.query.format || 'json';

    let data = {};

    if (type === 'all' || type === 'ads') {
      const adsResult = await databaseService.getAds({ limit: 10000 });
      data.ads = adsResult.data;
    }

    if (type === 'all' || type === 'matches') {
      const matchesResult = await databaseService.getMatches({ limit: 10000 });
      data.matches = matchesResult.data;
    }

    if (type === 'all' || type === 'sources') {
      const sources = await whatsappService.getSources();
      data.sources = sources;
    }

    if (type === 'all' || type === 'requests') {
      const requestsResult = await databaseService.getRequests({ limit: 10000 });
      data.requests = requestsResult.data;
    }

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="export_${type}_${Date.now()}.csv"`);
      res.send(convertToCSV(data));
    } else {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="export_${type}_${Date.now()}.json"`);
      res.json({
        success: true,
        exportedAt: new Date().toISOString(),
        data: data
      });
    }
  } catch (error) {
    logger.error('خطأ في تصدير البيانات:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تصدير البيانات'
    });
  }
});

async function testDatabase() {
  try {
    await databaseService.testConnection();
    return 'connected';
  } catch (error) {
    return 'disconnected';
  }
}

async function testWhatsApp() {
  try {
    return whatsappService.isConnected() ? 'connected' : 'disconnected';
  } catch (error) {
    return 'error';
  }
}

async function testAutomation() {
  try {
    return automationService.isRunning() ? 'running' : 'stopped';
  } catch (error) {
    return 'error';
  }
}

async function testNotifications() {
  try {
    return notificationsService.isInitialized() ? 'initialized' : 'not_initialized';
  } catch (error) {
    return 'error';
  }
}

function convertToCSV(data) {
  const csvData = [];
  
  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value) && value.length > 0) {
      const headers = Object.keys(value[0]);
      csvData.push(`=== ${key.toUpperCase()} ===`);
      csvData.push(headers.join(','));
      
      value.forEach(item => {
        const row = headers.map(header => {
          const cell = item[header];
          return typeof cell === 'string' ? `"${cell.replace(/"/g, '""')}"` : cell;
        });
        csvData.push(row.join(','));
      });
      
      csvData.push(''); 
    }
  }
  
  return csvData.join('\n');
}

module.exports = router;