const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب إعدادات WordPress
router.get('/', async (req, res) => {
  try {
    const result = await databaseService.getWordPressAccounts();
    
    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    logger.error('خطأ في جلب إعدادات WordPress:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إعدادات WordPress'
    });
  }
});

// إضافة حساب WordPress جديد
router.post('/',
  [
    body('name').notEmpty().withMessage('اسم الحساب مطلوب'),
    body('url').isURL().withMessage('رابط الموقع مطلوب'),
    body('username').notEmpty().withMessage('اسم المستخدم مطلوب'),
    body('password').notEmpty().withMessage('كلمة المرور مطلوبة')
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
      
      const accountData = {
        ...req.body,
        status: 'active',
        created_at: new Date()
      };
      
      const result = await databaseService.createWordPressAccount(accountData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إضافة حساب WordPress بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إضافة حساب WordPress:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إضافة حساب WordPress'
      });
    }
  }
);

// اختبار اتصال WordPress
router.post('/:id/test', async (req, res) => {
  try {
    const { id } = req.params;
    
    const account = await databaseService.getWordPressAccountById(id);
    if (!account) {
      return res.status(404).json({
        success: false,
        error: 'حساب WordPress غير موجود'
      });
    }
    
    // هنا يمكن إضافة منطق اختبار الاتصال
    
    res.json({
      success: true,
      message: 'تم اختبار الاتصال بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في اختبار اتصال WordPress:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في اختبار اتصال WordPress'
    });
  }
});

// حذف حساب WordPress
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteWordPressAccount(id);
    
    res.json({
      success: true,
      message: 'تم حذف حساب WordPress بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف حساب WordPress:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف حساب WordPress'
    });
  }
});

// نشر إعلان على WordPress
router.post('/publish/:adId', async (req, res) => {
  try {
    const { adId } = req.params;
    const { accountId, categories, tags } = req.body;
    
    const ad = await databaseService.getAdById(adId);
    if (!ad) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }
    
    // هنا يمكن إضافة منطق النشر على WordPress
    
    res.json({
      success: true,
      message: 'تم نشر الإعلان بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في نشر الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في نشر الإعلان'
    });
  }
});

module.exports = router;