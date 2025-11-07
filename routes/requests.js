const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب الطلبات
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, category, location } = req.query;
    
    const filters = {
      offset: (page - 1) * limit,
      limit: parseInt(limit),
      ...(status && { status }),
      ...(category && { category }),
      ...(location && { location })
    };
    
    const result = await databaseService.getRequests(filters);
    
    res.json({
      success: true,
      data: result.requests,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(result.count / limit),
        totalItems: result.count,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الطلبات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الطلبات'
    });
  }
});

// إنشاء طلب جديد
router.post('/', 
  [
    body('title').notEmpty().withMessage('عنوان الطلب مطلوب'),
    body('description').notEmpty().withMessage('وصف الطلب مطلوب'),
    body('category').notEmpty().withMessage('فئة الطلب مطلوبة'),
    body('location').notEmpty().withMessage('موقع الطلب مطلوب'),
    body('budget_min').optional().isNumeric().withMessage('الميزانية الدنيا يجب أن تكون رقماً'),
    body('budget_max').optional().isNumeric().withMessage('الميزانية العليا يجب أن تكون رقماً')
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
      
      const requestData = {
        ...req.body,
        user_id: req.user?.id,
        created_at: new Date(),
        status: 'active'
      };
      
      const result = await databaseService.createRequest(requestData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء الطلب بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء الطلب:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء الطلب'
      });
    }
  }
);

// جلب طلب محدد
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const request = await databaseService.getRequestById(id);
    
    if (!request) {
      return res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
    }
    
    res.json({
      success: true,
      data: request
    });
  } catch (error) {
    logger.error('خطأ في جلب الطلب:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الطلب'
    });
  }
});

// تحديث طلب
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = {
      ...req.body,
      updated_at: new Date()
    };
    
    const result = await databaseService.updateRequest(id, updateData);
    
    res.json({
      success: true,
      data: result,
      message: 'تم تحديث الطلب بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث الطلب:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث الطلب'
    });
  }
});

// حذف طلب
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteRequest(id);
    
    res.json({
      success: true,
      message: 'تم حذف الطلب بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف الطلب:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف الطلب'
    });
  }
});

module.exports = router;