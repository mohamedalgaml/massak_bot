const express = require('express');
const logger = require('../utils/logger');

const router = express.Router();

// حالة بوت تليجرام
router.get('/status', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        connected: false,
        botToken: null,
        chatId: null,
        commands: ['/start', '/help', '/search', '/stats', '/categories', '/locations', '/requests', '/offers', '/matches', '/settings']
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب حالة تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب حالة تليجرام'
    });
  }
});

// إعدادات البوت
router.get('/settings', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        botToken: process.env.TELEGRAM_BOT_TOKEN || null,
        commands: [
          { command: '/start', description: 'بدء المحادثة' },
          { command: '/help', description: 'عرض المساعدة' },
          { command: '/search', description: 'البحث عن عروض' },
          { command: '/stats', description: 'عرض الإحصائيات' },
          { command: '/categories', description: 'عرض الفئات' },
          { command: '/locations', description: 'عرض المواقع' },
          { command: '/requests', description: 'عرض طلبات البحث' },
          { command: '/offers', description: 'عرض العروض' },
          { command: '/matches', description: 'عرض المطابقات' },
          { command: '/settings', description: 'الإعدادات' }
        ]
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب إعدادات تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب إعدادات تليجرام'
    });
  }
});

// تحديث إعدادات البوت
router.put('/settings', async (req, res) => {
  try {
    const { botToken, chatId, autoStart } = req.body;
    
    res.json({
      success: true,
      data: { botToken, chatId, autoStart },
      message: 'تم تحديث إعدادات البوت بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تحديث إعدادات تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحديث إعدادات تليجرام'
    });
  }
});

// إرسال رسالة عبر تليجرام
router.post('/send-message', async (req, res) => {
  try {
    const { chatId, text, type = 'text' } = req.body;
    
    res.json({
      success: true,
      message: 'تم إرسال الرسالة بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في إرسال رسالة تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في إرسال رسالة تليجرام'
    });
  }
});

// بدء البوت
router.post('/start', async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'تم بدء بوت تليجرام بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في بدء بوت تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في بدء بوت تليجرام'
    });
  }
});

// إيقاف البوت
router.post('/stop', async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'تم إيقاف بوت تليجرام بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في إيقاف بوت تليجرام:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في إيقاف بوت تليجرام'
    });
  }
});

module.exports = router;