const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب الفلاتر
router.get('/', async (req, res) => {
  try {
    const { type, status } = req.query;
    
    const filters = {
      ...(type && { type }),
      ...(status && { status })
    };
    
    const result = await databaseService.getFilters(filters);
    
    res.json({
      success: true,
      data: result.filters
    });
  } catch (error) {
    logger.error('خطأ في جلب الفلاتر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الفلاتر'
    });
  }
});

// إنشاء فلتر جديد
router.post('/',
  [
    body('name').notEmpty().withMessage('اسم الفلتر مطلوب'),
    body('type').isIn(['include', 'exclude']).withMessage('نوع الفلتر غير صحيح'),
    body('category').notEmpty().withMessage('فئة الفلتر مطلوبة'),
    body('keywords').optional().isArray().withMessage('الكلمات المفتاحية يجب أن تكون مصفوفة'),
    body('patterns').optional().isArray().withMessage('الأنماط يجب أن تكون مصفوفة')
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
      
      const filterData = {
        ...req.body,
        status: 'active',
        created_at: new Date()
      };
      
      const result = await databaseService.createFilter(filterData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء الفلتر بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء الفلتر:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء الفلتر'
      });
    }
  }
);

// اختبار فلتر
router.post('/test', async (req, res) => {
  try {
    const { text, filterId } = req.body;
    
    // محاكاة اختبار الفلتر
    const testResult = {
      matches: true,
      reason: 'النص يحتوي على كلمات مطابقة',
      confidence: 85,
      matched_keywords: ['عقار', 'بيع']
    };
    
    res.json({
      success: true,
      data: testResult,
      message: 'تم اختبار الفلتر بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في اختبار الفلتر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في اختبار الفلتر'
    });
  }
});

// تطبيق فلاتر على نص
router.post('/apply', async (req, res) => {
  try {
    const { text } = req.body;
    
    // محاكاة تطبيق الفلاتر
    const result = {
      should_include: true,
      should_exclude: false,
      matched_filters: ['فلتر الاسم'],
      excluded_filters: [],
      score: 75
    };
    
    res.json({
      success: true,
      data: result,
      message: 'تم تطبيق الفلاتر بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تطبيق الفلاتر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تطبيق الفلاتر'
    });
  }
});

// حذف فلتر
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteFilter(id);
    
    res.json({
      success: true,
      message: 'تم حذف الفلتر بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف الفلتر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف الفلتر'
    });
  }
});

module.exports = router;