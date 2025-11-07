const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const nodemailer = require('nodemailer');
const twilio = require('twilio');
const axios = require('axios');

class NotificationsService {
  constructor() {
    this.emailTransporter = null;
    this.smsClient = null;
    this.isInitialized = false;
    this.notificationQueue = [];
    this.processingQueue = false;
    this.stats = {
      totalSent: 0,
      totalFailed: 0,
      byChannel: {
        in_app: 0,
        email: 0,
        sms: 0,
        whatsapp: 0,
        telegram: 0,
        webhook: 0
      }
    };
  }

  async initialize() {
    try {
      await this.setupEmailTransporter();
      await this.setupSmsClient();
      
      this.isInitialized = true;
      logger.info('تم تهيئة خدمة الإشعارات بنجاح');
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة خدمة الإشعارات:', error);
      return false;
    }
  }

  async setupEmailTransporter() {
    try {
      if (process.env.SMTP_HOST && process.env.SMTP_USER) {
        this.emailTransporter = nodemailer.createTransporter({
          host: process.env.SMTP_HOST,
          port: parseInt(process.env.SMTP_PORT) || 587,
          secure: process.env.SMTP_SECURE === 'true',
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
          },
          tls: {
            rejectUnauthorized: false
          }
        });

        await this.emailTransporter.verify();
        logger.info('تم تهيئة خدمة البريد الإلكتروني بنجاح');
      } else {
        logger.warn('إعدادات البريد الإلكتروني غير متوفرة');
      }
    } catch (error) {
      logger.error('خطأ في تهيئة البريد الإلكتروني:', error);
    }
  }

  async setupSmsClient() {
    try {
      if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
        this.smsClient = twilio(
          process.env.TWILIO_ACCOUNT_SID,
          process.env.TWILIO_AUTH_TOKEN
        );
        logger.info('تم تهيئة خدمة SMS بنجاح');
      } else {
        logger.warn('إعدادات SMS غير متوفرة');
      }
    } catch (error) {
      logger.error('خطأ في تهيئة SMS:', error);
    }
  }

  async createNotification(notificationData) {
    try {
      const query = `
        INSERT INTO notifications (
          type, title, message, recipient_type, recipient_id,
          channel, priority, data, status, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
        RETURNING *
      `;

      const result = await databaseService.query(query, [
        notificationData.type,
        notificationData.title,
        notificationData.message,
        notificationData.recipient_type,
        notificationData.recipient_id,
        notificationData.channel,
        notificationData.priority || 'normal',
        JSON.stringify(notificationData.data || {}),
        'pending'
      ]);

      const notification = result.rows[0];
      
      this.notificationQueue.push(notification);
      this.processQueue();
      
      logger.info(`تم إنشاء إشعار جديد: ${notification.id}`);
      return notification;
    } catch (error) {
      logger.error('خطأ في إنشاء الإشعار:', error);
      throw error;
    }
  }

  async processQueue() {
    if (this.processingQueue || this.notificationQueue.length === 0) {
      return;
    }

    this.processingQueue = true;

    try {
      while (this.notificationQueue.length > 0) {
        const notification = this.notificationQueue.shift();
        
        try {
          await this.sendNotification(notification);
        } catch (error) {
          logger.error('خطأ في إرسال إشعار:', error);
          
          await this.updateNotificationStatus(notification.id, 'failed', error.message);
          this.stats.totalFailed++;
        }
        
        await this.delay(1000);
      }
    } finally {
      this.processingQueue = false;
    }
  }

  async sendNotification(notification) {
    try {
      const channels = Array.isArray(notification.channel) ? 
        notification.channel : [notification.channel];

      let successCount = 0;
      let totalCount = channels.length;

      for (const channel of channels) {
        try {
          await this.sendToChannel(notification, channel);
          successCount++;
          this.stats.byChannel[channel] = (this.stats.byChannel[channel] || 0) + 1;
        } catch (error) {
          logger.error(`خطأ في إرسال إشعار عبر ${channel}:`, error);
        }
      }

      if (successCount === totalCount) {
        await this.updateNotificationStatus(notification.id, 'sent', null, new Date());
        this.stats.totalSent++;
      } else if (successCount === 0) {
        await this.updateNotificationStatus(notification.id, 'failed', 'فشل في جميع القنوات');
        this.stats.totalFailed++;
      } else {
        await this.updateNotificationStatus(notification.id, 'partial', `نجح ${successCount} من ${totalCount} قناة`);
        this.stats.totalSent++;
        this.stats.totalFailed++;
      }
    } catch (error) {
      logger.error('خطأ في معالجة الإشعار:', error);
      throw error;
    }
  }

  async sendToChannel(notification, channel) {
    switch (channel) {
      case 'in_app':
        return await this.sendInAppNotification(notification);
      case 'email':
        return await this.sendEmailNotification(notification);
      case 'sms':
        return await this.sendSmsNotification(notification);
      case 'whatsapp':
        return await this.sendWhatsAppNotification(notification);
      case 'telegram':
        return await this.sendTelegramNotification(notification);
      case 'webhook':
        return await this.sendWebhookNotification(notification);
      default:
        throw new Error(`قناة إشعار غير مدعومة: ${channel}`);
    }
  }

  async sendInAppNotification(notification) {
    try {
      if (global.io) {
        global.io.emit('notification', {
          id: notification.id,
          type: notification.type,
          title: notification.title,
          message: notification.message,
          priority: notification.priority,
          timestamp: notification.created_at,
          data: notification.data
        });
      }

      logger.info(`تم إرسال إشعار داخل التطبيق: ${notification.id}`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال إشعار داخل التطبيق:', error);
      throw error;
    }
  }

  async sendEmailNotification(notification) {
    if (!this.emailTransporter) {
      throw new Error('خدمة البريد الإلكتروني غير متوفرة');
    }

    try {
      const recipients = await this.getRecipients(notification);
      
      if (recipients.length === 0) {
        throw new Error('لا يوجد مستلمين بريد إلكتروني');
      }

      const mailOptions = {
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: recipients.join(', '),
        subject: notification.title,
        html: this.formatEmailContent(notification),
        priority: this.getEmailPriority(notification.priority)
      };

      const info = await this.emailTransporter.sendMail(mailOptions);
      
      logger.info(`تم إرسال بريد إلكتروني: ${info.messageId}`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال البريد الإلكتروني:', error);
      throw error;
    }
  }

  async sendSmsNotification(notification) {
    if (!this.smsClient) {
      throw new Error('خدمة SMS غير متوفرة');
    }

    try {
      const recipients = await this.getRecipients(notification);
      
      if (recipients.length === 0) {
        throw new Error('لا يوجد مستلمين SMS');
      }

      const message = this.formatSmsContent(notification);
      const from = process.env.TWILIO_PHONE_NUMBER;

      const results = [];
      for (const recipient of recipients) {
        try {
          const result = await this.smsClient.messages.create({
            body: message,
            from: from,
            to: recipient
          });
          results.push(result);
        } catch (error) {
          logger.error(`خطأ في إرسال SMS إلى ${recipient}:`, error);
          throw error;
        }
      }

      logger.info(`تم إرسال ${results.length} رسالة SMS`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال SMS:', error);
      throw error;
    }
  }

  async sendWhatsAppNotification(notification) {
    try {
      const whatsappService = require('./whatsappService');
      
      if (!whatsappService.isConnected()) {
        throw new Error('خدمة واتساب غير متوفرة');
      }

      const recipients = await this.getRecipients(notification);
      
      if (recipients.length === 0) {
        throw new Error('لا يوجد مستلمين واتساب');
      }

      const message = this.formatWhatsAppContent(notification);
      
      for (const recipient of recipients) {
        try {
          await whatsappService.sendMessage('default', recipient, message);
        } catch (error) {
          logger.error(`خطأ في إرسال واتساب إلى ${recipient}:`, error);
        }
      }

      logger.info(`تم إرسال ${recipients.length} رسالة واتساب`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال واتساب:', error);
      throw error;
    }
  }

  async sendTelegramNotification(notification) {
    try {
      const telegramService = require('./telegramService');
      
      if (!telegramService.isConnected()) {
        throw new Error('خدمة تليجرام غير متوفرة');
      }

      const recipients = await this.getRecipients(notification);
      
      if (recipients.length === 0) {
        throw new Error('لا يوجد مستلمين تليجرام');
      }

      const message = this.formatTelegramContent(notification);
      
      for (const recipient of recipients) {
        try {
          await telegramService.sendMessage(recipient, message, { parse_mode: 'HTML' });
        } catch (error) {
          logger.error(`خطأ في إرسال تليجرام إلى ${recipient}:`, error);
        }
      }

      logger.info(`تم إرسال ${recipients.length} رسالة تليجرام`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال تليجرام:', error);
      throw error;
    }
  }

  async sendWebhookNotification(notification) {
    try {
      const webhookUrls = await this.getWebhookUrls(notification);
      
      if (webhookUrls.length === 0) {
        throw new Error('لا يوجد URLs webhook');
      }

      const payload = {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        priority: notification.priority,
        timestamp: notification.created_at,
        data: notification.data
      };

      const results = [];
      for (const url of webhookUrls) {
        try {
          const response = await axios.post(url, payload, {
            timeout: 10000,
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'RealEstate-Automation/1.0'
            }
          });
          results.push({ url, status: response.status, success: true });
        } catch (error) {
          logger.error(`خطأ في إرسال webhook إلى ${url}:`, error);
          results.push({ url, status: error.response?.status || 0, success: false });
        }
      }

      const successCount = results.filter(r => r.success).length;
      if (successCount === 0) {
        throw new Error('فشل في جميع webhooks');
      }

      logger.info(`تم إرسال ${successCount} من ${webhookUrls.length} webhooks`);
      return true;
    } catch (error) {
      logger.error('خطأ في إرسال webhooks:', error);
      throw error;
    }
  }

  async getRecipients(notification) {
    try {
      switch (notification.recipient_type) {
        case 'all':
          return await this.getAllUsers();
        case 'user':
          return [notification.recipient_id];
        case 'group':
          return await this.getGroupMembers(notification.recipient_id);
        case 'role':
          return await this.getUsersByRole(notification.recipient_id);
        default:
          return [];
      }
    } catch (error) {
      logger.error('خطأ في جلب المستلمين:', error);
      return [];
    }
  }

  async getAllUsers() {
    try {
      const result = await databaseService.query(`
        SELECT email, phone FROM users WHERE is_active = true
      `);
      
      return result.rows
        .filter(row => row.email)
        .map(row => row.email);
    } catch (error) {
      logger.error('خطأ في جلب جميع المستخدمين:', error);
      return [];
    }
  }

  async getUsersByRole(role) {
    try {
      const result = await databaseService.query(`
        SELECT email, phone FROM users WHERE role = $1 AND is_active = true
      `, [role]);
      
      return result.rows
        .filter(row => row.email)
        .map(row => row.email);
    } catch (error) {
      logger.error('خطأ في جلب المستخدمين حسب الدور:', error);
      return [];
    }
  }

  async getGroupMembers(groupId) {
    try {
      const result = await databaseService.query(`
        SELECT email, phone FROM users WHERE group_id = $1 AND is_active = true
      `, [groupId]);
      
      return result.rows
        .filter(row => row.email)
        .map(row => row.email);
    } catch (error) {
      logger.error('خطأ في جلب أعضاء المجموعة:', error);
      return [];
    }
  }

  async getWebhookUrls(notification) {
    try {
      const query = `
        SELECT credential_value FROM api_credentials
        WHERE service_name = 'webhook' AND credential_type = 'webhook_url'
          AND is_active = true
      `;
      
      const result = await databaseService.query(query);
      return result.rows.map(row => row.credential_value);
    } catch (error) {
      logger.error('خطأ في جلب URLs webhook:', error);
      return [];
    }
  }

  formatEmailContent(notification) {
    const priorityColors = {
      urgent: '#dc3545',
      high: '#fd7e14',
      normal: '#28a745',
      low: '#6c757d'
    };

    const color = priorityColors[notification.priority] || '#28a745';
    
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .header { background-color: ${color}; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; }
          .footer { background-color: #f8f9fa; padding: 15px; text-align: center; font-size: 12px; }
          .priority { font-weight: bold; text-transform: uppercase; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${notification.title}</h1>
          <div class="priority">${notification.priority}</div>
        </div>
        <div class="content">
          <p>${notification.message}</p>
          ${notification.data ? `<pre>${JSON.stringify(notification.data, null, 2)}</pre>` : ''}
        </div>
        <div class="footer">
          <p>تم الإرسال في: ${new Date(notification.created_at).toLocaleString('ar-SA')}</p>
          <p>نظام أتمتة الإعلانات العقارية</p>
        </div>
      </body>
      </html>
    `;
  }

  formatSmsContent(notification) {
    const maxLength = 160;
    const content = `${notification.title}\n\n${notification.message}`;
    
    if (content.length <= maxLength) {
      return content;
    }
    
    return content.substring(0, maxLength - 3) + '...';
  }

  formatWhatsAppContent(notification) {
    return `🔔 *${notification.title}*\n\n${notification.message}`;
  }

  formatTelegramContent(notification) {
    const priorityEmoji = {
      urgent: '🔥',
      high: '⚡',
      normal: '📢',
      low: '💬'
    };

    const emoji = priorityEmoji[notification.priority] || '📢';
    
    return `${emoji} *${notification.title}*\n\n${notification.message}`;
  }

  getEmailPriority(priority) {
    const priorities = {
      urgent: 'high',
      high: 'high',
      normal: 'normal',
      low: 'low'
    };
    
    return priorities[priority] || 'normal';
  }

  async updateNotificationStatus(notificationId, status, errorMessage = null, sentAt = null) {
    try {
      const query = `
        UPDATE notifications 
        SET status = $1, sent_at = $2
        WHERE id = $3
        RETURNING *
      `;

      const result = await databaseService.query(query, [
        status,
        sentAt,
        notificationId
      ]);

      return result.rows[0];
    } catch (error) {
      logger.error('خطأ في تحديث حالة الإشعار:', error);
      return null;
    }
  }

  async getNotifications(filters = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        status,
        type,
        channel,
        date_from,
        date_to
      } = filters;

      const offset = (page - 1) * limit;
      let whereClause = 'WHERE 1=1';
      const params = [];
      let paramIndex = 1;

      if (status) {
        whereClause += ` AND status = $${paramIndex}`;
        params.push(status);
        paramIndex++;
      }

      if (type) {
        whereClause += ` AND type = $${paramIndex}`;
        params.push(type);
        paramIndex++;
      }

      if (channel) {
        whereClause += ` AND channel = $${paramIndex}`;
        params.push(channel);
        paramIndex++;
      }

      if (date_from) {
        whereClause += ` AND created_at >= $${paramIndex}`;
        params.push(date_from);
        paramIndex++;
      }

      if (date_to) {
        whereClause += ` AND created_at <= $${paramIndex}`;
        params.push(date_to);
        paramIndex++;
      }

      const countQuery = `SELECT COUNT(*) as total FROM notifications ${whereClause}`;
      const dataQuery = `
        SELECT * FROM notifications
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
      `;

      const [countResult, dataResult] = await Promise.all([
        databaseService.query(countQuery, params),
        databaseService.query(dataQuery, [...params, limit, offset])
      ]);

      return {
        data: dataResult.rows,
        total: parseInt(countResult.rows[0].total),
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(countResult.rows[0].total / limit)
      };
    } catch (error) {
      logger.error('خطأ في جلب الإشعارات:', error);
      throw error;
    }
  }

  async markAsRead(notificationId, userId = null) {
    try {
      const query = `
        UPDATE notifications 
        SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE id = $1 ${userId ? 'AND recipient_id = $2' : ''}
        RETURNING *
      `;

      const params = userId ? [notificationId, userId] : [notificationId];
      const result = await databaseService.query(query, params);
      
      return result.rows[0] || null;
    } catch (error) {
      logger.error('خطأ في تحديد الإشعار كمقروء:', error);
      throw error;
    }
  }

  async getUnreadCount(userId = null) {
    try {
      const query = `
        SELECT COUNT(*) as count FROM notifications
        WHERE is_read = false
        ${userId ? 'AND (recipient_id = $1 OR recipient_type = \'all\')' : ''}
      `;

      const result = await databaseService.query(query, userId ? [userId] : []);
      return parseInt(result.rows[0].count);
    } catch (error) {
      logger.error('خطأ في جلب عدد الإشعارات غير المقروءة:', error);
      return 0;
    }
  }

  async getNotificationStats() {
    try {
      const query = `
        SELECT 
          status,
          channel,
          type,
          COUNT(*) as count
        FROM notifications
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY status, channel, type
        ORDER BY created_at DESC
      `;

      const result = await databaseService.query(query);
      
      const stats = {
        total: 0,
        byStatus: {},
        byChannel: {},
        byType: {},
        recent: result.rows
      };

      result.rows.forEach(row => {
        stats.total += parseInt(row.count);
        
        stats.byStatus[row.status] = (stats.byStatus[row.status] || 0) + parseInt(row.count);
        stats.byChannel[row.channel] = (stats.byChannel[row.channel] || 0) + parseInt(row.count);
        stats.byType[row.type] = (stats.byType[row.type] || 0) + parseInt(row.count);
      });

      return stats;
    } catch (error) {
      logger.error('خطأ في جلب إحصائيات الإشعارات:', error);
      return {
        total: 0,
        byStatus: {},
        byChannel: {},
        byType: {},
        recent: []
      };
    }
  }

  async deleteNotification(notificationId) {
    try {
      const query = 'DELETE FROM notifications WHERE id = $1';
      const result = await databaseService.query(query, [notificationId]);
      
      return result.rowCount > 0;
    } catch (error) {
      logger.error('خطأ في حذف الإشعار:', error);
      return false;
    }
  }

  async bulkMarkAsRead(notificationIds, userId = null) {
    try {
      const query = `
        UPDATE notifications 
        SET is_read = true, read_at = CURRENT_TIMESTAMP
        WHERE id = ANY($1) ${userId ? 'AND recipient_id = $2' : ''}
      `;

      const params = userId ? [notificationIds, userId] : [notificationIds];
      const result = await databaseService.query(query, params);
      
      return result.rowCount;
    } catch (error) {
      logger.error('خطأ في تحديد الإشعارات كمقروءة:', error);
      return 0;
    }
  }

  async cleanupOldNotifications(days = 30) {
    try {
      const query = `
        DELETE FROM notifications 
        WHERE status = 'read' 
          AND read_at < CURRENT_TIMESTAMP - INTERVAL '${days} days'
      `;

      const result = await databaseService.query(query);
      logger.info(`تم حذف ${result.rowCount} إشعار قديم`);
      
      return result.rowCount;
    } catch (error) {
      logger.error('خطأ في تنظيف الإشعارات القديمة:', error);
      return 0;
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  isInitialized() {
    return this.isInitialized;
  }

  getStats() {
    return { ...this.stats };
  }

  stop() {
    this.isInitialized = false;
    this.notificationQueue = [];
    logger.info('تم إيقاف خدمة الإشعارات');
  }
}

module.exports = new NotificationsService();