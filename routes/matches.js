const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب المطابقات
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, type } = req.query;
    
    const filters = {
      offset: (page - 1) * limit,
      limit: parseInt(limit),
      ...(status && { status }),
      ...(type && { type })
    };
    
    const result = await databaseService.getMatches(filters);
    
    res.json({
      success: true,
      data: result.matches,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(result.count / limit),
        totalItems: result.count,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب المطابقات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب المطابقات'
    });
  }
});

// إنشاء مطابقة جديدة
router.post('/',
  [
    body('request_id').notEmpty().withMessage('معرف الطلب مطلوب'),
    body('ad_id').notEmpty().withMessage('معرف الإعلان مطلوب'),
    body('match_type').notEmpty().withMessage('نوع المطابقة مطلوب'),
    body('confidence_score').optional().isFloat({ min: 0, max: 100 }).withMessage('نقاط الثقة يجب أن تكون بين 0 و 100')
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
      
      const matchData = {
        ...req.body,
        status: 'active',
        created_at: new Date()
      };
      
      const result = await databaseService.createMatch(matchData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء المطابقة بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء المطابقة:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء المطابقة'
      });
    }
  }
);

// جلب مطابقة محددة
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const match = await databaseService.getMatchById(id);
    
    if (!match) {
      return res.status(404).json({
        success: false,
        error: 'المطابقة غير موجودة'
      });
    }
    
    res.json({
      success: true,
      data: match
    });
  } catch (error) {
    logger.error('خطأ في جلب المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب المطابقة'
    });
  }
});

// تحديث حالة المطابقة
router.put('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;
    
    const updateData = {
      status,
      notes,
      updated_at: new Date()
    };
    
    const result = await databaseService.updateMatch(id, updateData);
    
    res.json({
      success: true,
      data: result,
      message: 'تم تحديث حالة المطابقة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث المطابقة'
    });
  }
});

// حذف مطابقة
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteMatch(id);
    
    res.json({
      success: true,
      message: 'تم حذف المطابقة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف المطابقة'
    });
  }
});

module.exports = router;