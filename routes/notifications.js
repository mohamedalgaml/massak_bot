const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');

const router = express.Router();

// جلب الإشعارات
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, type, priority } = req.query;
    
    const filters = {
      offset: (page - 1) * limit,
      limit: parseInt(limit),
      ...(status && { status }),
      ...(type && { type }),
      ...(priority && { priority }),
      user_id: req.user?.id
    };
    
    const result = await databaseService.getNotifications(filters);
    
    res.json({
      success: true,
      data: result.notifications,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(result.count / limit),
        totalItems: result.count,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الإشعارات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإشعارات'
    });
  }
});

// إنشاء إشعار جديد
router.post('/',
  [
    body('title').notEmpty().withMessage('عنوان الإشعار مطلوب'),
    body('message').notEmpty().withMessage('رسالة الإشعار مطلوبة'),
    body('type').isIn(['info', 'success', 'warning', 'error', 'match', 'new_ad', 'automation']).withMessage('نوع الإشعار غير صحيح'),
    body('priority').isIn(['low', 'medium', 'high', 'urgent']).withMessage('أولوية الإشعار غير صحيحة'),
    body('recipient_id').optional().notEmpty().withMessage('معرف المستلم مطلوب')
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
      
      const notificationData = {
        ...req.body,
        sender_id: req.user?.id,
        status: 'pending',
        created_at: new Date()
      };
      
      const result = await databaseService.createNotification(notificationData);
      
      res.status(201).json({
        success: true,
        data: result,
        message: 'تم إنشاء الإشعار بنجاح'
      });
    } catch (error) {
      logger.error('خطأ في إنشاء الإشعار:', error);
      res.status(500).json({
        success: false,
        error: 'خطأ في إنشاء الإشعار'
      });
    }
  }
);

// جلب إشعار محدد
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await databaseService.getNotificationById(id);
    
    if (!notification) {
      return res.status(404).json({
        success: false,
        error: 'الإشعار غير موجود'
      });
    }
    
    res.json({
      success: true,
      data: notification
    });
  } catch (error) {
    logger.error('خطأ في جلب الإشعار:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإشعار'
    });
  }
});

// تعليم الإشعار كمقروء
router.put('/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    
    const notification = await databaseService.getNotificationById(id);
    if (!notification) {
      return res.status(404).json({
        success: false,
        error: 'الإشعار غير موجود'
      });
    }
    
    const result = await databaseService.updateNotification(id, {
      status: 'read',
      read_at: new Date()
    });
    
    res.json({
      success: true,
      data: result,
      message: 'تم تعليم الإشعار كمقروء'
    });
  } catch (error) {
    logger.error('خطأ في تعليم الإشعار كمقروء:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تعليم الإشعار كمقروء'
    });
  }
});

// تعليم جميع الإشعارات كمقروءة
router.put('/mark-all-read', async (req, res) => {
  try {
    const result = await databaseService.markAllNotificationsAsRead(req.user?.id);
    
    res.json({
      success: true,
      data: result,
      message: 'تم تعليم جميع الإشعارات كمقروءة'
    });
  } catch (error) {
    logger.error('خطأ في تعليم جميع الإشعارات كمقروءة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تعليم جميع الإشعارات كمقروءة'
    });
  }
});

// إرسال إشعار للمطابقات
router.post('/match-notification', async (req, res) => {
  try {
    const { match_id, requester_id, offerer_id } = req.body;
    
    const notifications = [
      {
        title: 'تم العثور على مطابقة',
        message: 'تم العثور على عرض يناسب طلبك',
        type: 'match',
        priority: 'high',
        recipient_id: requester_id,
        metadata: { match_id }
      },
      {
        title: 'تم العثور على مطابقة',
        message: 'تم العثور على طلب يناسب عرضك',
        type: 'match',
        priority: 'high',
        recipient_id: offerer_id,
        metadata: { match_id }
      }
    ];
    
    const results = await Promise.all(
      notifications.map(notif => databaseService.createNotification({
        ...notif,
        status: 'pending',
        created_at: new Date()
      }))
    );
    
    res.json({
      success: true,
      data: results,
      message: 'تم إرسال إشعارات المطابقة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في إرسال إشعارات المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في إرسال إشعارات المطابقة'
    });
  }
});

// إعدادات الإشعارات
router.get('/settings', async (req, res) => {
  try {
    const userId = req.user?.id;
    const settings = await databaseService.getNotificationSettings(userId);
    
    res.json({
      success: true,
      data: settings
    });
  } catch (error) {
    logger.error('خطأ في جلب إعدادات الإشعارات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إعدادات الإشعارات'
    });
  }
});

// تحديث إعدادات الإشعارات
router.put('/settings', async (req, res) => {
  try {
    const userId = req.user?.id;
    const { email_enabled, sms_enabled, whatsapp_enabled, telegram_enabled, push_enabled } = req.body;
    
    const result = await databaseService.updateNotificationSettings(userId, {
      email_enabled,
      sms_enabled,
      whatsapp_enabled,
      telegram_enabled,
      push_enabled,
      updated_at: new Date()
    });
    
    res.json({
      success: true,
      data: result,
      message: 'تم تحديث إعدادات الإشعارات بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث إعدادات الإشعارات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث إعدادات الإشعارات'
    });
  }
});

// حذف إشعار
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await databaseService.deleteNotification(id);
    
    res.json({
      success: true,
      message: 'تم حذف الإشعار بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف الإشعار:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في حذف الإشعار'
    });
  }
});

// إحصائيات الإشعارات
router.get('/stats', async (req, res) => {
  try {
    const userId = req.user?.id;
    const stats = await databaseService.getNotificationStats(userId);
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات الإشعارات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إحصائيات الإشعارات'
    });
  }
});

module.exports = router;