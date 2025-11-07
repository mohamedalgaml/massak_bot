const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');

const router = express.Router();

// تحليل نص بالذكاء الاصطناعي
router.post('/analyze',
  [
    body('text').notEmpty().withMessage('النص المراد تحليله مطلوب'),
    body('type').isIn(['ad', 'request', 'general']).withMessage('نوع التحليل غير صحيح')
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
      
      const { text, type } = req.body;
      
      // محاكاة تحليل الذكاء الاصطناعي
      const analysis = {
        category: type === 'ad' ? 'real_estate' : 'general',
        sentiment: 'positive',
        confidence: 85,
        entities: {
          location: 'unknown',
          price: null,
          type: 'general'
        },
        keywords: ['عقار', 'بيع', 'شراء'],
        summary: 'تم تحليل النص بنجاح',
        is_duplicate: false,
        duplicate_score: 0
      };
      
      res.json({
        success: true,
        data: analysis,
        message: 'تم تحليل النص بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في تحليل النص:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في تحليل النص'
      });
    }
  }
);

// كشف التكرار
router.post('/check-duplicate',
  [
    body('text').notEmpty().withMessage('النص المراد فحصه مطلوب'),
    body('type').isIn(['ad', 'request']).withMessage('نوع الفحص غير صحيح')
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
      
      const { text, type } = req.body;
      
      // محاكاة فحص التكرار
      const duplicateCheck = {
        is_duplicate: false,
        duplicate_score: 15,
        similar_content: [],
        recommendation: 'مقبول للنشر'
      };
      
      res.json({
        success: true,
        data: duplicateCheck,
        message: 'تم فحص التكرار بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في فحص التكرار:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في فحص التكرار'
      });
    }
  }
);

// توليد ملخص
router.post('/generate-summary',
  [
    body('text').notEmpty().withMessage('النص مطلوب'),
    body('length').optional().isIn(['short', 'medium', 'long']).withMessage('الطول غير صحيح')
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
      
      const { text, length = 'medium' } = req.body;
      
      // محاكاة توليد ملخص
      const summary = {
        summary: 'ملخص مولد بواسطة الذكاء الاصطناعي',
        length,
        key_points: ['نقطة 1', 'نقطة 2', 'نقطة 3'],
        confidence: 90
      };
      
      res.json({
        success: true,
        data: summary,
        message: 'تم توليد الملخص بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في توليد الملخص:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في توليد الملخص'
      });
    }
  }
);

// إعدادات الذكاء الاصطناعي
router.get('/settings', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        provider: 'google',
        model: 'generative-ai',
        language: 'ar',
        confidence_threshold: 80,
        auto_analyze: true,
        auto_classify: true
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب إعدادات AI:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إعدادات AI'
    });
  }
});

// تحديث إعدادات الذكاء الاصطناعي
router.put('/settings', async (req, res) => {
  try {
    const { confidence_threshold, auto_analyze, auto_classify } = req.body;
    
    res.json({
      success: true,
      data: { confidence_threshold, auto_analyze, auto_classify },
      message: 'تم تحديث إعدادات AI بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث إعدادات AI:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث إعدادات AI'
    });
  }
});

module.exports = router;