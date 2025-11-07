const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب المصادر
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, type, status } = req.query;
    
    const filters = {
      offset: (page - 1) * limit,
      limit: parseInt(limit),
      ...(type && { type }),
      ...(status && { status })
    };
    
    const result = await databaseService.getSources(filters);
    
    res.json({
      success: true,
      data: result.sources,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(result.count / limit),
        totalItems: result.count,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب المصادر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب المصادر'
    });
  }
});

// إنشاء مصدر جديد
router.post('/',
  [
    body('name').notEmpty().withMessage('اسم المصدر مطلوب'),
    body('type').isIn(['whatsapp', 'telegram', 'website', 'scraping']).withMessage('نوع المصدر غير صحيح'),
    body('url').optional().isURL().withMessage('الرابط يجب أن يكون صحيحاً'),
    body('whatsapp_group_id').optional().notEmpty().withMessage('معرف مجموعة واتساب مطلوب'),
    body('telegram_chat_id').optional().notEmpty().withMessage('معرف دردشة تليجرام مطلوب')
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
      
      const sourceData = {
        ...req.body,
        status: 'active',
        created_at: new Date()
      };
      
      const result = await databaseService.createSource(sourceData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء المصدر بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء المصدر:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء المصدر'
      });
    }
  }
);

// جلب مصدر محدد
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const source = await databaseService.getSourceById(id);
    
    if (!source) {
      return res.status(404).json({
        success: false,
        error: 'المصدر غير موجود'
      });
    }
    
    res.json({
      success: true,
      data: source
    });
  } catch (error) {
    logger.error('خطأ في جلب المصدر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب المصدر'
    });
  }
});

// تحديث مصدر
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = {
      ...req.body,
      updated_at: new Date()
    };
    
    const result = await databaseService.updateSource(id, updateData);
    
    res.json({
      success: true,
      data: result,
      message: 'تم تحديث المصدر بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث المصدر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث المصدر'
    });
  }
});

// تبديل حالة المصدر (تفعيل/إلغاء تفعيل)
router.put('/:id/toggle', async (req, res) => {
  try {
    const { id } = req.params;
    const source = await databaseService.getSourceById(id);
    
    if (!source) {
      return res.status(404).json({
        success: false,
        error: 'المصدر غير موجود'
      });
    }
    
    const newStatus = source.status === 'active' ? 'inactive' : 'active';
    const result = await databaseService.updateSource(id, { 
      status: newStatus,
      updated_at: new Date()
    });
    
    res.json({
      success: true,
      data: result,
      message: `تم ${newStatus === 'active' ? 'تفعيل' : 'إلغاء تفعيل'} المصدر بنجاح`
    });
  } catch (error) {
    logger.error('خطأ في تبديل حالة المصدر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تبديل حالة المصدر'
    });
  }
});

// حذف مصدر
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteSource(id);
    
    res.json({
      success: true,
      message: 'تم حذف المصدر بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف المصدر:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف المصدر'
    });
  }
});

module.exports = router;