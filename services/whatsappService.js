const fs = require('fs').promises;
const path = require('path');
const qrcode = require('qrcode-terminal');
const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const aiService = require('./aiService');
const filtersService = require('./filtersService');

let makeWASocket, DisconnectReason, useMultiFileAuthState, delay, fetchLatestBaileysVersion, generateWAMessage, generateWAMessageFromContent;


(async () => {
  const baileys = await import('@whiskeysockets/baileys');
  makeWASocket = baileys.default;
  DisconnectReason = baileys.DisconnectReason;
  useMultiFileAuthState = baileys.useMultiFileAuthState;
  delay = baileys.delay;
  fetchLatestBaileysVersion = baileys.fetchLatestBaileysVersion;
  generateWAMessage = baileys.generateWAMessage;
  generateWAMessageFromContent = baileys.generateWAMessageFromContent;
})();

class WhatsAppService {
  constructor() {
    this.sockets = new Map();
    this.isConnected = false;
    this.currentSession = null;
    this.messageQueue = [];
    this.processingQueue = false;
  }
  async initialize() {
    try {
      const sessionsPath = process.env.WHATSAPP_SESSION_PATH || './whatsapp-sessions';
      
      try {
        await fs.access(sessionsPath);
      } catch (error) {
        await fs.mkdir(sessionsPath, { recursive: true });
      }

      await this.loadExistingSessions();
      
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة خدمة واتساب:', error);
      return false;
    }
  }

  async loadExistingSessions() {
    try {
      const sessionsPath = process.env.WHATSAPP_SESSION_PATH || './whatsapp-sessions';
      const files = await fs.readdir(sessionsPath);
      
      const authFiles = files.filter(file => 
        file.endsWith('-creds.json') || 
        file.endsWith('-session.json') ||
        file.endsWith('-key-')
      );

      for (const file of authFiles) {
        try {
          const sessionName = file.replace(/-creds\.json$|(-session\.json$|(-key-.+)$)/, '');
          await this.createSession(sessionName);
        } catch (error) {
          logger.error(`خطأ في تحميل جلسة واتساب:`, error);
        }
      }
    } catch (error) {
      logger.error('خطأ في تحميل الجلسات الموجودة:', error);
    }
  }

  async createSession(sessionName) {
    try {
      const sessionsPath = process.env.WHATSAPP_SESSION_PATH || './whatsapp-sessions';
      const sessionPath = path.join(sessionsPath, sessionName);
      
      await fs.mkdir(sessionPath, { recursive: true });
      
      const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
      
      const { version, isLatest } = await fetchLatestBaileysVersion();
      logger.info(`إصدار Baileys: ${version.join('.')} (الأحدث: ${isLatest})`);

      const socket = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: true,
        browserDescription: ['Real Estate Automation', 'Chrome', '1.0.0'],
        defaultQueryTimeoutMs: 60000,
        connectTimeoutMs: 60000,
        qrTimeout: 60000,
        defaultEphemeral: 0
      });

      const sessionData = {
        name: sessionName,
        socket: socket,
        state: state,
        saveCreds: saveCreds,
        isConnected: false,
        qrCode: null,
        phoneNumber: null,
        lastActivity: Date.now()
      };

      this.setupEventHandlers(socket, sessionData);
      
      this.sockets.set(sessionName, sessionData);
      
      return sessionData;
    } catch (error) {
      logger.error(`خطأ في إنشاء جلسة واتساب:`, error);
      throw error;
    }
  }

  setupEventHandlers(socket, sessionData) {
    socket.ws.on('CB:call', async (call) => {
      if (call.status === 'offer') {
        logger.info(`مكالمة واردة من ${call.from}`);
        await socket.rejectCall(call.id, call.from);
      }
    });

    socket.ev.on('CB:call', async (call) => {
      logger.info('مكالمة مرفوضة:', call);
    });

    socket.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      
      sessionData.lastActivity = Date.now();

      if (connection === 'close') {
        const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
        sessionData.isConnected = false;
        
        if (shouldReconnect) {
          logger.info('محاولة إعادة الاتصال...');
          setTimeout(() => this.createSession(sessionData.name), 5000);
        } else {
          logger.info('تم تسجيل الخروج من واتساب');
        }
      }

      if (connection === 'open') {
        sessionData.isConnected = true;
        this.isConnected = true;
        logger.info(`تم الاتصال بنجاح بجلسة ${sessionData.name}`);
        
        try {
          const user = await socket.getMe();
          sessionData.phoneNumber = user.id;
          logger.info(`رقم الهاتف: ${user.id}`);
        } catch (error) {
          logger.error('خطأ في جلب بيانات المستخدم:', error);
        }
      }

      if (qr) {
        sessionData.qrCode = qr;
        logger.info('رمز QR متوفر للجلسة:', sessionData.name);
        this.displayQR(qr, sessionData.name);
      }
    });

    socket.ev.on('creds.update', sessionData.saveCreds);

    socket.ev.on('messages.upsert', async (messageUpdate) => {
      try {
        for (const message of messageUpdate.messages) {
          if (!message.key.fromMe) {
            await this.processMessage(socket, message, sessionData);
          }
        }
      } catch (error) {
        logger.error('خطأ في معالجة الرسائل:', error);
      }
    });

    socket.ev.on('groups.update', async (update) => {
      try {
        for (const group of update) {
          await this.updateGroupInfo(sessionData.name, group);
        }
      } catch (error) {
        logger.error('خطأ في تحديث معلومات المجموعة:', error);
      }
    });

    socket.ev.on('groups.upsert', async (groups) => {
      try {
        for (const group of groups) {
          await this.updateGroupInfo(sessionData.name, group);
        }
      } catch (error) {
        logger.error('خطأ في إضافة المجموعات الجديدة:', error);
      }
    });
  }

  displayQR(qr, sessionName) {
    try {
      console.log(`\n=== رمز QR للجلسة: ${sessionName} ===`);
      qrcode.generate(qr, { small: true });
      console.log('امسح الرمز باستخدام واتساب\n');
    } catch (error) {
      logger.error('خطأ في عرض رمز QR:', error);
    }
  }

  async processMessage(socket, message, sessionData) {
    try {
      const messageInfo = {
        sessionName: sessionData.name,
        id: message.key.id,
        from: message.key.remoteJid,
        fromName: message.pushName || message.key.participant || 'غير معروف',
        timestamp: message.messageTimestamp,
        type: Object.keys(message.message)[0],
        text: '',
        hasMedia: false,
        mediaUrl: null
      };

      if (message.message.conversation) {
        messageInfo.text = message.message.conversation;
      }

      if (message.message.extendedTextMessage) {
        messageInfo.text = message.message.extendedTextMessage.text;
      }

      if (message.message.imageMessage) {
        messageInfo.hasMedia = true;
        messageInfo.text = message.message.imageMessage.caption || '';
        
        try {
          const media = await socket.downloadMediaMessage(message);
          if (media) {
            messageInfo.mediaUrl = await this.saveMedia(media, 'image', messageInfo.id);
          }
        } catch (error) {
          logger.error('خطأ في تحميل الصورة:', error);
        }
      }

      if (message.message.videoMessage) {
        messageInfo.hasMedia = true;
        messageInfo.text = message.message.videoMessage.caption || '';
        
        try {
          const media = await socket.downloadMediaMessage(message);
          if (media) {
            messageInfo.mediaUrl = await this.saveMedia(media, 'video', messageInfo.id);
          }
        } catch (error) {
          logger.error('خطأ في تحميل الفيديو:', error);
        }
      }

      if (message.message.documentMessage) {
        messageInfo.hasMedia = true;
        messageInfo.text = message.message.documentMessage.caption || '';
        
        try {
          const media = await socket.downloadMediaMessage(message);
          if (media) {
            messageInfo.mediaUrl = await this.saveMedia(media, 'document', messageInfo.id);
          }
        } catch (error) {
          logger.error('خطأ في تحميل المستند:', error);
        }
      }

      if (messageInfo.text && messageInfo.text.trim()) {
        this.messageQueue.push(messageInfo);
        this.processQueue();
      }
    } catch (error) {
      logger.error('خطأ في معالجة الرسالة:', error);
    }
  }

  async processQueue() {
    if (this.processingQueue || this.messageQueue.length === 0) {
      return;
    }

    this.processingQueue = true;

    try {
      while (this.messageQueue.length > 0) {
        const messageInfo = this.messageQueue.shift();
        
        try {
          await this.analyzeAndProcessMessage(messageInfo);
        } catch (error) {
          logger.error('خطأ في معالجة رسالة:', error);
        }
        
        await delay(1000);
      }
    } finally {
      this.processingQueue = false;
    }
  }

  async analyzeAndProcessMessage(messageInfo) {
    try {
      if (messageInfo.from.endsWith('@g.us') || messageInfo.from.endsWith('@broadcast')) {
        const isFromGroup = messageInfo.from.endsWith('@g.us');
        const groupJid = messageInfo.from;
        const senderJid = messageInfo.from;
        const senderName = messageInfo.fromName;

        const analysis = await aiService.analyzeText(
          messageInfo.text,
          messageInfo.mediaUrl,
          isFromGroup
        );

        if (analysis.isAd && analysis.confidence >= parseFloat(process.env.AI_CONFIDENCE_THRESHOLD || 0.7)) {
          const source = await this.getOrCreateSource(messageInfo.sessionName, groupJid);
          
          if (!source) {
            logger.error('لم يتم العثور على مصدر للمجموعة:', groupJid);
            return;
          }

          const isDuplicate = await databaseService.checkDuplicateAd(
            source.id,
            analysis.normalizedText
          );

          if (!isDuplicate) {
            const adData = {
              source_id: source.id,
              original_message_id: messageInfo.id,
              sender_jid: senderJid,
              sender_name: senderName,
              text_original: messageInfo.text,
              text_processed: analysis.processedText,
              text_enhanced: analysis.enhancedText,
              normalized_text: analysis.normalizedText,
              image_urls: messageInfo.mediaUrl ? [messageInfo.mediaUrl] : null,
              category: analysis.category,
              subcategory: analysis.subcategory,
              property_type: analysis.propertyType,
              listing_type: analysis.listingType,
              price_min: analysis.priceMin,
              price_max: analysis.priceMax,
              price_currency: analysis.priceCurrency,
              area_min: analysis.areaMin,
              area_max: analysis.areaMax,
              area_unit: analysis.areaUnit,
              location_city: analysis.locationCity,
              location_area: analysis.locationArea,
              location_neighborhood: analysis.locationNeighborhood,
              rooms_min: analysis.roomsMin,
              rooms_max: analysis.roomsMax,
              bathrooms: analysis.bathrooms,
              parking_spaces: analysis.parkingSpaces,
              furnished: analysis.furnished,
              utilities_included: analysis.utilitiesIncluded,
              features: analysis.features,
              contact_name: analysis.contactName,
              contact_phone: analysis.contactPhone,
              contact_whatsapp: analysis.contactWhatsapp,
              contact_email: analysis.contactEmail,
              ai_confidence: analysis.confidence,
              ai_analysis: analysis.details,
              moderation_status: 'pending',
              created_at: new Date(messageInfo.timestamp * 1000)
            };

            const ad = await databaseService.createAd(adData);
            logger.info(`تم إنشاء إعلان جديد: ${ad.id}`);
            
            if (global.io) {
              global.io.emit('new-ad', {
                id: ad.id,
                category: ad.category,
                text: ad.text_original,
                confidence: ad.ai_confidence
              });
            }
          } else {
            logger.info('تم تجاهل إعلان مكرر');
          }
        }
      }
    } catch (error) {
      logger.error('خطأ في تحليل ومعالجة الرسالة:', error);
    }
  }

  async getOrCreateSource(sessionName, groupJid) {
    try {
      const query = `
        SELECT ws.* 
        FROM whatsapp_sources ws
        JOIN whatsapp_sessions wss ON ws.session_id = wss.id
        WHERE ws.jid = $1 AND wss.session_name = $2
      `;
      
      const result = await databaseService.query(query, [groupJid, sessionName]);
      
      if (result.rows.length > 0) {
        return result.rows[0];
      }

      const sessionQuery = 'SELECT id FROM whatsapp_sessions WHERE session_name = $1';
      const sessionResult = await databaseService.query(sessionQuery, [sessionName]);
      
      if (sessionResult.rows.length === 0) {
        return null;
      }

      const createSourceQuery = `
        INSERT INTO whatsapp_sources (session_id, jid, name, type, is_active, auto_scrape)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `;

      const groupInfo = await this.getGroupInfo(sessionName, groupJid);
      const sourceName = groupInfo ? groupInfo.subject : 'مجموعة غير معروفة';
      
      const createResult = await databaseService.query(createSourceQuery, [
        sessionResult.rows[0].id,
        groupJid,
        sourceName,
        'group',
        true,
        true
      ]);

      return createResult.rows[0];
    } catch (error) {
      logger.error('خطأ في إنشاء أو جلب مصدر:', error);
      return null;
    }
  }

  async getGroupInfo(sessionName, groupJid) {
    try {
      const session = this.sockets.get(sessionName);
      if (!session || !session.isConnected) {
        return null;
      }

      const groupInfo = await session.socket.groupMetadata(groupJid);
      return groupInfo;
    } catch (error) {
      logger.error(`خطأ في جلب معلومات المجموعة ${groupJid}:`, error);
      return null;
    }
  }

  async updateGroupInfo(sessionName, groupUpdate) {
    try {
      const query = `
        UPDATE whatsapp_sources 
        SET name = $1, participant_count = $2, updated_at = CURRENT_TIMESTAMP
        WHERE jid = $3
        RETURNING *
      `;
      
      const result = await databaseService.query(query, [
        groupUpdate.subject || 'مجموعة',
        groupUpdate.size || 0,
        groupUpdate.id
      ]);
      
      return result.rows[0];
    } catch (error) {
      logger.error('خطأ في تحديث معلومات المجموعة:', error);
      return null;
    }
  }

  async saveMedia(media, type, messageId) {
    try {
      const uploadsPath = process.env.UPLOADS_PATH || './uploads';
      await fs.mkdir(uploadsPath, { recursive: true });
      
      const fileName = `${type}_${messageId}_${Date.now()}`;
      const filePath = path.join(uploadsPath, fileName);
      
      await fs.writeFile(filePath, media);
      
      return `/uploads/${fileName}`;
    } catch (error) {
      logger.error('خطأ في حفظ الملف:', error);
      return null;
    }
  }

  async sendMessage(sessionName, to, text, options = {}) {
    try {
      const session = this.sockets.get(sessionName);
      if (!session || !session.isConnected) {
        throw new Error(`الجلسة ${sessionName} غير متصلة`);
      }

      const message = {
        text: text,
        ...options
      };

      const result = await session.socket.sendMessage(to, message);
      logger.info(`تم إرسال رسالة إلى ${to}`);
      
      return result;
    } catch (error) {
      logger.error(`خطأ في إرسال الرسالة:`, error);
      throw error;
    }
  }

  async sendMediaMessage(sessionName, to, mediaPath, caption = '', options = {}) {
    try {
      const session = this.sockets.get(sessionName);
      if (!session || !session.isConnected) {
        throw new Error(`الجلسة ${sessionName} غير متصلة`);
      }

      const filePath = path.join(process.cwd(), mediaPath.replace('/uploads/', 'uploads/'));
      const media = await fs.readFile(filePath);
      
      const message = {
        caption: caption,
        ...options
      };

      if (mediaPath.includes('image_')) {
        message.image = media;
      } else if (mediaPath.includes('video_')) {
        message.video = media;
      } else if (mediaPath.includes('document_')) {
        message.document = media;
      } else {
        message.file = media;
      }

      const result = await session.socket.sendMessage(to, message);
      logger.info(`تم إرسال ملف إلى ${to}`);
      
      return result;
    } catch (error) {
      logger.error(`خطأ في إرسال الملف:`, error);
      throw error;
    }
  }

  async getSessions() {
    const sessions = [];
    
    for (const [name, session] of this.sockets) {
      sessions.push({
        name: name,
        isConnected: session.isConnected,
        phoneNumber: session.phoneNumber,
        qrCode: session.qrCode,
        lastActivity: session.lastActivity
      });
    }
    
    return sessions;
  }

  async getSources(sessionName = null) {
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (sessionName) {
      whereClause += ` AND wss.session_name = $${paramIndex}`;
      params.push(sessionName);
      paramIndex++;
    }

    const query = `
      SELECT ws.*, wss.session_name
      FROM whatsapp_sources ws
      JOIN whatsapp_sessions wss ON ws.session_id = wss.id
      ${whereClause}
      ORDER BY ws.created_at DESC
    `;
    
    const result = await databaseService.query(query, params);
    return result.rows;
  }

  async updateSourceStatus(sourceId, isActive, autoScrape = null) {
    const updateFields = ['is_active = $1'];
    const params = [isActive];
    let paramIndex = 2;

    if (autoScrape !== null) {
      updateFields.push(`auto_scrape = $${paramIndex}`);
      params.push(autoScrape);
      paramIndex++;
    }

    const query = `
      UPDATE whatsapp_sources 
      SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    params.push(sourceId);
    const result = await databaseService.query(query, params);
    return result.rows[0];
  }

  async addSource(sessionName, jid, name, type = 'group', description = '') {
    try {
      const sessionQuery = 'SELECT id FROM whatsapp_sessions WHERE session_name = $1';
      const sessionResult = await databaseService.query(sessionQuery, [sessionName]);
      
      if (sessionResult.rows.length === 0) {
        throw new Error(`الجلسة ${sessionName} غير موجودة`);
      }

      const query = `
        INSERT INTO whatsapp_sources (session_id, jid, name, type, description, is_active, auto_scrape)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `;

      const result = await databaseService.query(query, [
        sessionResult.rows[0].id,
        jid,
        name,
        type,
        description,
        true,
        true
      ]);

      return result.rows[0];
    } catch (error) {
      logger.error('خطأ في إضافة مصدر:', error);
      throw error;
    }
  }

  async disconnect(sessionName = null) {
    try {
      if (sessionName) {
        const session = this.sockets.get(sessionName);
        if (session) {
          await session.socket.logout();
          this.sockets.delete(sessionName);
          logger.info(`تم قطع الاتصال من جلسة ${sessionName}`);
        }
      } else {
        for (const [name, session] of this.sockets) {
          await session.socket.logout();
        }
        this.sockets.clear();
        this.isConnected = false;
        logger.info('تم قطع الاتصال من جميع جلسات واتساب');
      }
    } catch (error) {
      logger.error('خطأ في قطع الاتصال:', error);
    }
  }

  isConnected() {
    return this.isConnected;
  }
}

module.exports = new WhatsAppService();

