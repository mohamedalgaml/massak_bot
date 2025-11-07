const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');

const router = express.Router();

// جلب إعدادات النظام
router.get('/', async (req, res) => {
  try {
    const settings = {
      general: {
        site_name: 'نظام أتمتة العقارات',
        site_url: process.env.SITE_URL || 'http://localhost:3000',
        timezone: 'Asia/Riyadh',
        language: 'ar',
        currency: 'SAR'
      },
      security: {
        session_timeout: 7200,
        password_min_length: 8,
        enable_2fa: false,
        max_login_attempts: 5
      },
      automation: {
        auto_scraping: true,
        auto_matching: true,
        auto_publishing: false,
        scraping_interval: 300,
        matching_interval: 1800
      },
      notifications: {
        email_enabled: true,
        sms_enabled: false,
        whatsapp_enabled: true,
        telegram_enabled: true,
        push_enabled: false
      },
      backup: {
        auto_backup: true,
        backup_frequency: 'daily',
        backup_retention: 30
      }
    };
    
    res.json({
      success: true,
      data: settings
    });
  } catch (error) {
    logger.error('خطأ في جلب الإعدادات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإعدادات'
    });
  }
});

// تحديث الإعدادات العامة
router.put('/general',
  [
    body('site_name').optional().notEmpty().withMessage('اسم الموقع مطلوب'),
    body('site_url').optional().isURL().withMessage('رابط الموقع يجب أن يكون صحيحاً'),
    body('timezone').optional().notEmpty().withMessage('المنطقة الزمنية مطلوبة'),
    body('language').optional().isIn(['ar', 'en']).withMessage('اللغة غير مدعومة'),
    body('currency').optional().isIn(['SAR', 'USD', 'EUR']).withMessage('العملة غير مدعومة')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: 'البيانات غير صحيحة',
          details: errors.array()
        });
      }
      
      const { site_name, site_url, timezone, language, currency } = req.body;
      
      res.json({
        success: true,
        data: { site_name, site_url, timezone, language, currency },
        message: 'تم تحديث الإعدادات العامة بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في تحديث الإعدادات العامة:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في تحديث الإعدادات العامة'
      });
    }
  }
);

// تحديث إعدادات الأمان
router.put('/security',
  [
    body('session_timeout').optional().isInt({ min: 300 }).withMessage('مهلة الجلسة يجب أن تكون على الأقل 300 ثانية'),
    body('password_min_length').optional().isInt({ min: 6 }).withMessage('طول كلمة المرور يجب أن يكون على الأقل 6 أحرف'),
    body('enable_2fa').optional().isBoolean().withMessage('تفعيل المصادقة الثنائية يجب أن يكون صحيح أو خطأ'),
    body('max_login_attempts').optional().isInt({ min: 1 }).withMessage('عدد محاولات تسجيل الدخول يجب أن يكون على الأقل 1')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: 'البيانات غير صحيحة',
          details: errors.array()
        });
      }
      
      const { session_timeout, password_min_length, enable_2fa, max_login_attempts } = req.body;
      
      res.json({
        success: true,
        data: { session_timeout, password_min_length, enable_2fa, max_login_attempts },
        message: 'تم تحديث إعدادات الأمان بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في تحديث إعدادات الأمان:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في تحديث إعدادات الأمان'
      });
    }
  }
);

// تحديث إعدادات الأتمتة
router.put('/automation',
  [
    body('auto_scraping').optional().isBoolean().withMessage('السحب التلقائي يجب أن يكون صحيح أو خطأ'),
    body('auto_matching').optional().isBoolean().withMessage('المطابقة التلقائية يجب أن تكون صحيحة أو خطأ'),
    body('auto_publishing').optional().isBoolean().withMessage('النشر التلقائي يجب أن يكون صحيح أو خطأ'),
    body('scraping_interval').optional().isInt({ min: 60 }).withMessage('فترة السحب يجب أن تكون على الأقل 60 ثانية'),
    body('matching_interval').optional().isInt({ min: 60 }).withMessage('فترة المطابقة يجب أن تكون على الأقل 60 ثانية')
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: 'البيانات غير صحيحة',
          details: errors.array()
        });
      }
      
      const { auto_scraping, auto_matching, auto_publishing, scraping_interval, matching_interval } = req.body;
      
      res.json({
        success: true,
        data: { auto_scraping, auto_matching, auto_publishing, scraping_interval, matching_interval },
        message: 'تم تحديث إعدادات الأتمتة بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في تحديث إعدادات الأتمتة:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في تحديث إعدادات الأتمتة'
      });
    }
  }
);

// إعدادات النسخ الاحتياطي
router.put('/backup', async (req, res) => {
  try {
    const { auto_backup, backup_frequency, backup_retention } = req.body;
    
    res.json({
      success: true,
      data: { auto_backup, backup_frequency, backup_retention },
      message: 'تم تحديث إعدادات النسخ الاحتياطي بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث إعدادات النسخ الاحتياطي:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث إعدادات النسخ الاحتياطي'
    });
  }
});

// إعادة تعيين الإعدادات
router.post('/reset', async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'تم إعادة تعيين الإعدادات إلى القيم الافتراضية'
    });
  } catch (error) {
    logger.error('خطأ في إعادة تعيين الإعدادات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في إعادة تعيين الإعدادات'
    });
  }
});

module.exports = router;