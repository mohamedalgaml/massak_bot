const express = require('express');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// إحصائيات عامة
router.get('/overview', async (req, res) => {
  try {
    const period = req.query.period || '30d';
    const today = new Date();
    const startDate = new Date();
    
    if (period === '7d') {
      startDate.setDate(today.getDate() - 7);
    } else if (period === '30d') {
      startDate.setDate(today.getDate() - 30);
    } else if (period === '90d') {
      startDate.setDate(today.getDate() - 90);
    }
    
    const stats = await databaseService.getStatistics({
      start_date: startDate,
      end_date: today
    });
    
    const overview = {
      total_ads: stats.total_ads || 0,
      total_requests: stats.total_requests || 0,
      total_matches: stats.total_matches || 0,
      pending_ads: stats.pending_ads || 0,
      approved_ads: stats.approved_ads || 0,
      rejected_ads: stats.rejected_ads || 0,
      active_sources: stats.active_sources || 0,
      automation_tasks_running: stats.automation_tasks_running || 0
    };
    
    res.json({
      success: true,
      data: overview
    });
  } catch (error) {
    logger.error('خطأ في جلب الإحصائيات العامة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإحصائيات العامة'
    });
  }
});

// إحصائيات يومية
router.get('/daily', async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 30;
    const stats = await databaseService.getDailyStats(days);
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب الإحصائيات اليومية:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإحصائيات اليومية'
    });
  }
});

// إحصائيات الفئات
router.get('/categories', async (req, res) => {
  try {
    const stats = await databaseService.getCategoryStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات الفئات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات الفئات'
    });
  }
});

// إحصائيات المواقع
router.get('/locations', async (req, res) => {
  try {
    const stats = await databaseService.getLocationStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات المواقع:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات المواقع'
    });
  }
});

// إحصائيات المصادر
router.get('/sources', async (req, res) => {
  try {
    const stats = await databaseService.getSourceStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات المصادر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات المصادر'
    });
  }
});

// إحصائيات الأداء
router.get('/performance', async (req, res) => {
  try {
    const stats = await databaseService.getPerformanceStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات الأداء:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات الأداء'
    });
  }
});

// إحصائيات المطابقات
router.get('/matches', async (req, res) => {
  try {
    const stats = await databaseService.getMatchStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات المطابقات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات المطابقات'
    });
  }
});

// تصدير الإحصائيات
router.get('/export', async (req, res) => {
  try {
    const { format = 'json', type = 'overview' } = req.query;
    
    const stats = await databaseService.exportStatistics(type);
    
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="statistics-${type}.csv"`);
      res.send(stats.csv);
    } else {
      res.json({
        success: true,
        data: stats,
        message: 'تم تصدير الإحصائيات بنجاح'
      });
    }
  } catch (error) {
    logger.error('خطأ في تصدير الإحصائيات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تصدير الإحصائيات'
    });
  }
});

// إحصائيات مفصلة لنقطة زمنية محددة
router.get('/timeframe', async (req, res) => {
  try {
    const { start_date, end_date, metric } = req.query;
    
    if (!start_date || !end_date) {
      return res.status(400).json({
        success: false,
        error: 'تاريخ البداية والنهاية مطلوبان'
      });
    }
    
    const stats = await databaseService.getTimeFrameStats({
      start_date: new Date(start_date),
      end_date: new Date(end_date),
      metric
    });
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات الإطار الزمني:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات الإطار الزمني'
    });
  }
});

module.exports = router;