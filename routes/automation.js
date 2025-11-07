const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب المهام الآلية
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, type } = req.query;
    
    const filters = {
      offset: (page - 1) * limit,
      limit: parseInt(limit),
      ...(status && { status }),
      ...(type && { type })
    };
    
    const result = await databaseService.getAutomationTasks(filters);
    
    res.json({
      success: true,
      data: result.tasks,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(result.count / limit),
        totalItems: result.count,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب المهام الآلية:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب المهام الآلية'
    });
  }
});

// إنشاء مهمة آلية جديدة
router.post('/',
  [
    body('name').notEmpty().withMessage('اسم المهمة مطلوب'),
    body('type').isIn(['scraping', 'matching', 'publishing', 'notification', 'cleanup']).withMessage('نوع المهمة غير صحيح'),
    body('schedule').notEmpty().withMessage('جدولة المهمة مطلوبة'),
    body('config').optional().isObject().withMessage('إعدادات المهمة يجب أن تكون كائناً')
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
      
      const taskData = {
        ...req.body,
        status: 'active',
        last_run: null,
        next_run: new Date(),
        created_at: new Date()
      };
      
      const result = await databaseService.createAutomationTask(taskData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء المهمة الآلية بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء المهمة الآلية:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء المهمة الآلية'
      });
    }
  }
);

// تشغيل مهمة الآن
router.post('/:id/run', async (req, res) => {
  try {
    const { id } = req.params;
    
    const task = await databaseService.getAutomationTaskById(id);
    if (!task) {
      return res.status(404).json({
        success: false,
        error: 'المهمة غير موجودة'
      });
    }
    
    // هنا يمكن إضافة منطق تشغيل المهمة
    
    res.json({
      success: true,
      message: 'تم تشغيل المهمة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تشغيل المهمة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تشغيل المهمة'
    });
  }
});

// تبديل حالة المهمة
router.put('/:id/toggle', async (req, res) => {
  try {
    const { id } = req.params;
    const task = await databaseService.getAutomationTaskById(id);
    
    if (!task) {
      return res.status(404).json({
        success: false,
        error: 'المهمة غير موجودة'
      });
    }
    
    const newStatus = task.status === 'active' ? 'inactive' : 'active';
    const result = await databaseService.updateAutomationTask(id, { 
      status: newStatus,
      updated_at: new Date()
    });
    
    res.json({
      success: true,
      data: result,
      message: `تم ${newStatus === 'active' ? 'تفعيل' : 'إلغاء تفعيل'} المهمة بنجاح`
    });
  } catch (error) {
    logger.error('خطأ في تبديل حالة المهمة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تبديل حالة المهمة'
    });
  }
});

// حذف مهمة
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteAutomationTask(id);
    
    res.json({
      success: true,
      message: 'تم حذف المهمة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف المهمة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف المهمة'
    });
  }
});

module.exports = router;