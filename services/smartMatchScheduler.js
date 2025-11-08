const cron = require('node-cron');
const logger = require('../utils/logger');
const smartMatchService = require('./smartMatchService');
const notificationsService = require('./notificationsService');

class SmartMatchScheduler {
  constructor() {
    this.scheduledJobs = new Map();
    this.isRunning = false;
  }

  initialize() {
    try {
      this.scheduleAutoMatching();
      this.scheduleMatchAnalysis();
      this.schedulePerformanceReport();
      this.scheduleCleanup();
      
      this.isRunning = true;
      logger.info('تم تهيئة جدولة المطابقة الذكية بنجاح');
      
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة جدولة المطابقة الذكية:', error);
      return false;
    }
  }

  scheduleAutoMatching() {
    try {
      const job = cron.schedule('0 */6 * * *', async () => {
        try {
          logger.info('بدء المطابقة التلقائية المجدولة');
          const startTime = Date.now();
          
          const matchCount = await smartMatchService.autoMatchAllRequests();
          
          const duration = Date.now() - startTime;
          logger.info(`انتهت المطابقة التلقائية: ${matchCount} مطابقة جديدة في ${duration}ms`);

          await this.sendScheduleReport('auto_match', {
            matchCount,
            duration,
            timestamp: new Date()
          });

        } catch (error) {
          logger.error('خطأ في المطابقة التلقائية المجدولة:', error);
          
          await this.sendScheduleError('auto_match', error);
        }
      }, {
        scheduled: true,
        timezone: 'Asia/Riyadh'
      });

      this.scheduledJobs.set('autoMatch', job);
      logger.info('تم جدولة المطابقة التلقائية كل 6 ساعات');

    } catch (error) {
      logger.error('خطأ في جدولة المطابقة التلقائية:', error);
    }
  }

  scheduleMatchAnalysis() {
    try {
      const job = cron.schedule('0 2 * * *', async () => {
        try {
          logger.info('بدء تحليل المطابقات اليومي');
          const startTime = Date.now();
          
          await this.analyzeMatchPerformance();
          
          const duration = Date.now() - startTime;
          logger.info(`انتهى تحليل المطابقات في ${duration}ms`);

        } catch (error) {
          logger.error('خطأ في تحليل المطابقات المجدول:', error);
        }
      }, {
        scheduled: true,
        timezone: 'Asia/Riyadh'
      });

      this.scheduledJobs.set('matchAnalysis', job);
      logger.info('تم جدولة تحليل المطابقات يومياً في الساعة 2 صباحاً');

    } catch (error) {
      logger.error('خطأ في جدولة تحليل المطابقات:', error);
    }
  }

  schedulePerformanceReport() {
    try {
      const job = cron.schedule('0 9 * * 1', async () => {
        try {
          logger.info('بدء إعداد التقرير الأسبوعي');
          const startTime = Date.now();
          
          await this.generateWeeklyReport();
          
          const duration = Date.now() - startTime;
          logger.info(`انتهى إعداد التقرير الأسبوعي في ${duration}ms`);

        } catch (error) {
          logger.error('خطأ في إعداد التقرير الأسبوعي:', error);
        }
      }, {
        scheduled: true,
        timezone: 'Asia/Riyadh'
      });

      this.scheduledJobs.set('performanceReport', job);
      logger.info('تم جدولة التقرير الأسبوعي كل يوم إثنين في الساعة 9 صباحاً');

    } catch (error) {
      logger.error('خطأ في جدولة التقرير الأسبوعي:', error);
    }
  }

  scheduleCleanup() {
    try {
      const job = cron.schedule('0 3 * * 0', async () => {
        try {
          logger.info('بدء تنظيف البيانات القديمة');
          const startTime = Date.now();
          
          await this.cleanupOldData();
          
          const duration = Date.now() - startTime;
          logger.info(`انتهى تنظيف البيانات في ${duration}ms`);

        } catch (error) {
          logger.error('خطأ في تنظيف البيانات المجدول:', error);
        }
      }, {
        scheduled: true,
        timezone: 'Asia/Riyadh'
      });

      this.scheduledJobs.set('cleanup', job);
      logger.info('تم جدولة تنظيف البيانات كل يوم أحد في الساعة 3 صباحاً');

    } catch (error) {
      logger.error('خطأ في جدولة تنظيف البيانات:', error);
    }
  }

  async analyzeMatchPerformance() {
    try {
      const stats = await smartMatchService.getMatchStatistics();
      
      const report = {
        type: 'match_analysis',
        title: 'تقرير تحليل المطابقات اليومي',
        date: new Date().toISOString(),
        summary: {
          totalMatches: stats.total,
          averageScore: stats.averageScore,
          highQualityMatches: (stats.byType.exact?.count || 0) + (stats.byType.high?.count || 0),
          mediumQualityMatches: stats.byType.medium?.count || 0,
          lowQualityMatches: (stats.byType.low?.count || 0) + (stats.byType.possible?.count || 0)
        },
        recommendations: this.generatePerformanceRecommendations(stats)
      };

      await this.sendNotificationToAdmins('match_analysis', report);
      
      return report;

    } catch (error) {
      logger.error('خطأ في تحليل أداء المطابقات:', error);
      throw error;
    }
  }

  generatePerformanceRecommendations(stats) {
    const recommendations = [];

    if (stats.averageScore < 0.6) {
      recommendations.push({
        type: 'warning',
        message: 'متوسط نقاط المطابقة منخفض، يُنصح بمراجعة معايير المطابقة'
      });
    }

    if ((stats.byType.possible?.count || 0) > stats.total * 0.3) {
      recommendations.push({
        type: 'info',
        message: 'نسبة عالية من المطابقات المحتملة، قد تحتاج لفلترة أفضل'
      });
    }

    if (stats.total < 10) {
      recommendations.push({
        type: 'suggestion',
        message: 'قليل من المطابقات، يُنصح بفحص بيانات الطلبات والإعلانات'
      });
    }

    return recommendations;
  }

  async generateWeeklyReport() {
    try {
      const performance = await this.getWeeklyPerformance();
      const trends = await this.getMatchTrends();
      
      const report = {
        type: 'weekly_report',
        title: 'التقرير الأسبوعي للمطابقة الذكية',
        period: this.getWeekPeriod(),
        summary: {
          totalMatches: performance.totalMatches,
          avgDailyMatches: performance.avgDailyMatches,
          qualityImprovement: this.calculateQualityImprovement(trends),
          systemHealth: this.assessSystemHealth(performance)
        },
        trends: trends,
        recommendations: this.generateWeeklyRecommendations(performance, trends)
      };

      await this.sendNotificationToAdmins('weekly_report', report);
      await this.saveReport(report);
      
      return report;

    } catch (error) {
      logger.error('خطأ في إعداد التقرير الأسبوعي:', error);
      throw error;
    }
  }

  async getWeeklyPerformance() {
    const databaseService = require('./databaseService');
    
    const query = `
      SELECT 
        COUNT(*) as total_matches,
        AVG(confidence_score) as avg_score,
        COUNT(CASE WHEN confidence_score >= 0.8 THEN 1 END) as high_quality,
        COUNT(CASE WHEN confidence_score >= 0.6 AND confidence_score < 0.8 THEN 1 END) as medium_quality,
        COUNT(CASE WHEN confidence_score < 0.6 THEN 1 END) as low_quality
      FROM matches
      WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
    `;

    const result = await databaseService.query(query);
    const row = result.rows[0];

    return {
      totalMatches: parseInt(row.total_matches),
      avgScore: parseFloat(row.avg_score) || 0,
      highQuality: parseInt(row.high_quality),
      mediumQuality: parseInt(row.medium_quality),
      lowQuality: parseInt(row.low_quality),
      avgDailyMatches: parseInt(row.total_matches) / 7
    };
  }

  async getMatchTrends() {
    const databaseService = require('./databaseService');
    
    const query = `
      SELECT 
        DATE_TRUNC('day', created_at) as date,
        COUNT(*) as matches,
        AVG(confidence_score) as avg_score
      FROM matches
      WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
      GROUP BY DATE_TRUNC('day', created_at)
      ORDER BY date
    `;

    const result = await databaseService.query(query);
    
    return result.rows.map(row => ({
      date: row.date.toISOString().split('T')[0],
      matches: parseInt(row.matches),
      avgScore: parseFloat(row.avg_score) || 0
    }));
  }

  calculateQualityImprovement(trends) {
    if (trends.length < 2) return 0;
    
    const recent = trends.slice(-3).reduce((sum, day) => sum + day.avgScore, 0) / 3;
    const previous = trends.slice(-6, -3).reduce((sum, day) => sum + day.avgScore, 0) / 3;
    
    return ((recent - previous) / previous * 100) || 0;
  }

  assessSystemHealth(performance) {
    const score = performance.avgScore;
    
    if (score >= 0.8) return 'ممتاز';
    if (score >= 0.7) return 'جيد جداً';
    if (score >= 0.6) return 'جيد';
    if (score >= 0.5) return 'مقبول';
    return 'يحتاج تحسين';
  }

  getWeekPeriod() {
    const end = new Date();
    const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
    
    return {
      start: start.toISOString().split('T')[0],
      end: end.toISOString().split('T')[0]
    };
  }

  generateWeeklyRecommendations(performance, trends) {
    const recommendations = [];

    if (performance.avgScore < 0.6) {
      recommendations.push({
        priority: 'عالي',
        title: 'تحسين جودة المطابقة',
        description: 'متوسط نقاط المطابقة منخفض، يُنصح بمراجعة خوارزمية المطابقة'
      });
    }

    if (performance.totalMatches < 50) {
      recommendations.push({
        priority: 'متوسط',
        title: 'زيادة نشاط المطابقة',
        description: 'قليل من المطابقات، يُنصح بفحص قاعدة البيانات والطلبات الجديدة'
      });
    }

    const trendDirection = trends.length > 1 ? 
      (trends[trends.length - 1].matches > trends[0].matches ? 'تصاعدي' : 'تنازلي') : 'مستقر';

    if (trendDirection === 'تنازلي') {
      recommendations.push({
        priority: 'متوسط',
        title: 'تراجع في النشاط',
        description: 'اتجاه تنازلي في عدد المطابقات، يُنصح بفحص النظام'
      });
    }

    return recommendations;
  }

  async cleanupOldData() {
    try {
      const databaseService = require('./databaseService');
      let cleanedRecords = 0;

      const queries = [
        {
          name: 'Old interactions',
          query: `DELETE FROM user_match_interactions 
                  WHERE created_at < CURRENT_DATE - INTERVAL '90 days'`,
          days: 90
        },
        {
          name: 'Old notifications',
          query: `DELETE FROM notifications 
                  WHERE status = 'read' 
                  AND read_at < CURRENT_DATE - INTERVAL '30 days'`,
          days: 30
        },
        {
          name: 'Failed matches',
          query: `DELETE FROM matches 
                  WHERE status = 'failed' 
                  AND created_at < CURRENT_DATE - INTERVAL '7 days'`,
          days: 7
        }
      ];

      for (const { name, query } of queries) {
        try {
          const result = await databaseService.query(query);
          cleanedRecords += result.rowCount;
          logger.info(`تم حذف ${result.rowCount} سجل من ${name}`);
        } catch (error) {
          logger.error(`خطأ في تنظيف ${name}:`, error);
        }
      }

      logger.info(`انتهى التنظيف: ${cleanedRecords} سجل تم حذفه`);
      
      return cleanedRecords;

    } catch (error) {
      logger.error('خطأ في تنظيف البيانات:', error);
      throw error;
    }
  }

  async sendNotificationToAdmins(type, data) {
    try {
      const notification = {
        type: type,
        title: this.getNotificationTitle(type),
        message: this.formatNotificationMessage(type, data),
        recipient_type: 'role',
        recipient_id: 'admin',
        channel: 'in_app',
        priority: this.getNotificationPriority(type),
        data: data
      };

      await notificationsService.createNotification(notification);

    } catch (error) {
      logger.error('خطأ في إرسال إشعار المدراء:', error);
    }
  }

  getNotificationTitle(type) {
    const titles = {
      'auto_match': 'تقرير المطابقة التلقائية',
      'match_analysis': 'تقرير تحليل المطابقات',
      'weekly_report': 'التقرير الأسبوعي',
      'error': 'خطأ في النظام'
    };
    
    return titles[type] || 'نظام المطابقة الذكية';
  }

  formatNotificationMessage(type, data) {
    switch (type) {
      case 'auto_match':
        return `تم إجراء مطابقة تلقائية جديدة.\nالمطابقات: ${data.matchCount}\nالوقت: ${data.duration}ms`;
      
      case 'match_analysis':
        return `تحليل يومي للمطابقات.\nإجمالي: ${data.summary.totalMatches}\nمتوسط النقاط: ${(data.summary.avgScore * 100).toFixed(1)}%`;
      
      case 'weekly_report':
        return `التقرير الأسبوعي جاهز.\nالمطابقات: ${data.summary.totalMatches}\nالصحة: ${data.summary.systemHealth}`;
      
      case 'error':
        return `خطأ في نظام المطابقة: ${data.message}`;
      
      default:
        return 'نظام المطابقة الذكية يعمل بشكل طبيعي';
    }
  }

  getNotificationPriority(type) {
    const priorities = {
      'auto_match': 'low',
      'match_analysis': 'normal',
      'weekly_report': 'normal',
      'error': 'high'
    };
    
    return priorities[type] || 'normal';
  }

  async sendScheduleReport(jobType, data) {
    logger.info(`تقرير جدولة ${jobType}:`, data);
  }

  async sendScheduleError(jobType, error) {
    logger.error(`خطأ في مهمة مجدولة ${jobType}:`, error);
  }

  async saveReport(report) {
    try {
      const databaseService = require('./databaseService');
      
      const query = `
        INSERT INTO system_reports (
          report_type, report_data, created_at
        )
        VALUES ($1, $2, CURRENT_TIMESTAMP)
        RETURNING id
      `;

      const result = await databaseService.query(query, [
        report.type,
        JSON.stringify(report)
      ]);

      logger.info(`تم حفظ التقرير: ${result.rows[0].id}`);

    } catch (error) {
      logger.error('خطأ في حفظ التقرير:', error);
    }
  }

  async triggerManualMatch(userId = null) {
    try {
      logger.info('بدء المطابقة اليدوية');
      const startTime = Date.now();

      if (userId) {
        const requestQuery = 'SELECT id FROM requests WHERE created_by = $1 AND status = $2';
        const requests = await databaseService.query(requestQuery, [userId, 'active']);
        
        let totalMatches = 0;
        for (const req of requests.rows) {
          const matches = await smartMatchService.findMatchesForRequest(req.id);
          totalMatches += matches.length;
        }
        
        const duration = Date.now() - startTime;
        logger.info(`انتهت المطابقة اليدوية للمستخدم ${userId}: ${totalMatches} مطابقة في ${duration}ms`);
        
        return { matches: totalMatches, duration };
      } else {
        const count = await smartMatchService.autoMatchAllRequests();
        const duration = Date.now() - startTime;
        
        logger.info(`انتهت المطابقة اليدوية الشاملة: ${count} مطابقة في ${duration}ms`);
        
        return { matches: count, duration };
      }

    } catch (error) {
      logger.error('خطأ في المطابقة اليدوية:', error);
      throw error;
    }
  }

  isRunning() {
    return this.isRunning;
  }

  stop() {
    try {
      this.scheduledJobs.forEach((job, name) => {
        job.stop();
        logger.info(`تم إيقاف مهمة ${name}`);
      });

      this.scheduledJobs.clear();
      this.isRunning = false;
      
      logger.info('تم إيقاف جميع مهام جدولة المطابقة الذكية');
      
    } catch (error) {
      logger.error('خطأ في إيقاف مهام الجدولة:', error);
    }
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      scheduledJobs: Array.from(this.scheduledJobs.keys()),
      jobCount: this.scheduledJobs.size
    };
  }
}

module.exports = new SmartMatchScheduler();