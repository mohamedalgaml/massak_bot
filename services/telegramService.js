const TelegramBot = require('node-telegram-bot-api');
const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const aiService = require('./aiService');

class TelegramService {
  constructor() {
    this.bot = null;
    this.isConnected = false;
    this.webhookUrl = null;
    this.userSessions = new Map();
    this.commandHandlers = new Map();
  }

  async initialize() {
    try {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      
      if (!token) {
        logger.warn('رمز بوت تليجرام غير متوفر. خدمة تليجرام غير متاحة');
        return false;
      }

      this.webhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
      
      if (this.webhookUrl) {
        this.bot = new TelegramBot(token, { webHook: { port: 8443 } });
        await this.bot.setWebHook(this.webhookUrl);
      } else {
        this.bot = new TelegramBot(token, { polling: true });
      }

      this.setupEventHandlers();
      this.setupCommands();
      
      await this.testConnection();
      
      this.isConnected = true;
      logger.info('تم تهيئة خدمة تليجرام بنجاح');
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة خدمة تليجرام:', error);
      this.isConnected = false;
      return false;
    }
  }

  setupEventHandlers() {
    this.bot.on('webhook_error', (error) => {
      logger.error('خطأ في webhook تليجرام:', error);
    });

    this.bot.on('polling_error', (error) => {
      logger.error('خطأ في polling تليجرام:', error);
    });

    this.bot.on('message', async (message) => {
      try {
        await this.handleMessage(message);
      } catch (error) {
        logger.error('خطأ في معالجة رسالة تليجرام:', error);
      }
    });

    this.bot.on('callback_query', async (callbackQuery) => {
      try {
        await this.handleCallbackQuery(callbackQuery);
      } catch (error) {
        logger.error('خطأ في معالجة callback query:', error);
      }
    });

    this.bot.on('photo', async (message) => {
      try {
        await this.handlePhoto(message);
      } catch (error) {
        logger.error('خطأ في معالجة صورة تليجرام:', error);
      }
    });

    this.bot.on('document', async (message) => {
      try {
        await this.handleDocument(message);
      } catch (error) {
        logger.error('خطأ في معالجة مستند تليجرام:', error);
      }
    });

    this.bot.on('contact', async (message) => {
      try {
        await this.handleContact(message);
      } catch (error) {
        logger.error('خطأ في معالجة جهة اتصال تليجرام:', error);
      }
    });

    this.bot.on('location', async (message) => {
      try {
        await this.handleLocation(message);
      } catch (error) {
        logger.error('خطأ في معالجة موقع تليجرام:', error);
      }
    });
  }

  setupCommands() {
    this.commandHandlers.set('/start', this.handleStartCommand.bind(this));
    this.commandHandlers.set('/help', this.handleHelpCommand.bind(this));
    this.commandHandlers.set('/ads', this.handleAdsCommand.bind(this));
    this.commandHandlers.set('/search', this.handleSearchCommand.bind(this));
    this.commandHandlers.set('/requests', this.handleRequestsCommand.bind(this));
    this.commandHandlers.set('/stats', this.handleStatsCommand.bind(this));
    this.commandHandlers.set('/settings', this.handleSettingsCommand.bind(this));
    this.commandHandlers.set('/categories', this.handleCategoriesCommand.bind(this));
    this.commandHandlers.set('/locations', this.handleLocationsCommand.bind(this));
    this.commandHandlers.set('/contact', this.handleContactCommand.bind(this));
  }

  async handleMessage(message) {
    const chatId = message.chat.id;
    const userId = message.from.id;
    const userName = message.from.username || message.from.first_name || 'مستخدم';
    const text = message.text || '';

    if (text.startsWith('/')) {
      await this.handleCommand(message);
      return;
    }

    const session = this.getUserSession(userId);
    session.lastActivity = new Date();

    if (session.state === 'waiting_for_search') {
      await this.handleSearchInput(message, session);
      return;
    }

    if (session.state === 'waiting_for_request') {
      await this.handleRequestInput(message, session);
      return;
    }

    if (session.state === 'waiting_for_contact') {
      await this.handleContactInput(message, session);
      return;
    }

    await this.sendWelcomeMessage(chatId, userName);
  }

  async handleCommand(message) {
    const chatId = message.chat.id;
    const command = message.text.split(' ')[0].toLowerCase();
    const args = message.text.split(' ').slice(1);

    const handler = this.commandHandlers.get(command);
    if (handler) {
      await handler(message, args);
    } else {
      await this.bot.sendMessage(chatId, 
        `عذراً، الأمر "${command}" غير معروف. اكتب /help للحصول على قائمة الأوامر المتاحة.`
      );
    }
  }

  async handleStartCommand(message) {
    const chatId = message.chat.id;
    const userId = message.from.id;
    const userName = message.from.username || message.from.first_name || 'مستخدم';

    const welcomeMessage = `
مرحباً ${userName}! 

أنا بوت أتمتة الإعلانات العقارية. يمكنني مساعدتك في:

• البحث عن الإعلانات العقارية
• إدارة طلبات العقار
• عرض إحصائيات النظام
• البحث حسب الموقع أو الفئة

اكتب /help لعرض جميع الأوامر المتاحة.
    `;

    await this.bot.sendMessage(chatId, welcomeMessage, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🔍 البحث عن إعلانات', callback_data: 'search' },
            { text: '📋 عرض الإعلانات', callback_data: 'ads' }
          ],
          [
            { text: '📝 طلب عقار', callback_data: 'request' },
            { text: '📊 الإحصائيات', callback_data: 'stats' }
          ],
          [
            { text: '🏠 الفئات', callback_data: 'categories' },
            { text: '📍 المواقع', callback_data: 'locations' }
          ]
        ]
      }
    });

    this.getUserSession(userId);
  }

  async handleHelpCommand(message) {
    const chatId = message.chat.id;
    
    const helpMessage = `
🤖 **أوامر البوت المتاحة:**

**البحث والاستعلام:**
• /ads - عرض أحدث الإعلانات
• /search - البحث في الإعلانات
• /requests - عرض طلبات العقار
• /categories - عرض الفئات المتاحة
• /locations - عرض المواقع المتاحة

**الإحصائيات والمعلومات:**
• /stats - إحصائيات النظام
• /contact - معلومات التواصل

**كيفية الاستخدام:**
1. استخدم /search لبدء البحث
2. اتبع التعليمات التي سأرسلها
3. اختر من النتائج المعروضة

**نصائح:**
• استخدم كلمات مفتاحية واضحة
• يمكنك البحث بالمدينة أو النوع
• البوت يعمل 24/7 تلقائياً
    `;

    await this.bot.sendMessage(chatId, helpMessage, { parse_mode: 'Markdown' });
  }

  async handleAdsCommand(message, args) {
    const chatId = message.chat.id;
    const page = parseInt(args[0]) || 1;
    const limit = 5;

    try {
      const adsResult = await databaseService.getAds({
        page: page,
        limit: limit,
        status: 'active'
      });

      if (adsResult.data.length === 0) {
        await this.bot.sendMessage(chatId, 'لا توجد إعلانات متاحة حالياً.');
        return;
      }

      for (const ad of adsResult.data) {
        const adMessage = this.formatAdMessage(ad);
        await this.bot.sendMessage(chatId, adMessage, { parse_mode: 'HTML' });
      }

      if (adsResult.pages > page) {
        await this.bot.sendMessage(chatId, 
          `صفحة ${page} من ${adsResult.pages}\n\nاكتب: /ads ${page + 1}`
        );
      }
    } catch (error) {
      logger.error('خطأ في عرض الإعلانات:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في جلب الإعلانات. حاول مرة أخرى لاحقاً.');
    }
  }

  async handleSearchCommand(message, args) {
    const chatId = message.chat.id;
    const userId = message.from.id;

    const session = this.getUserSession(userId);
    session.state = 'waiting_for_search';

    const searchMessage = `
🔍 **البحث في الإعلانات**

يمكنك البحث باستخدام:
• نوع العقار (شقة، فيلا، أرض)
• المدينة (الرياض، جدة، الدمام)
• الفئة (إيجار، بيع)
• كلمات مفتاحية

مثال: "شقة إيجار الرياض"

اكتب كلمة البحث أو "إلغاء" للعودة:
    `;

    await this.bot.sendMessage(chatId, searchMessage, { parse_mode: 'Markdown' });
  }

  async handleSearchInput(message, session) {
    const chatId = message.chat.id;
    const userId = message.from.id;
    const searchText = message.text.trim();

    if (searchText.toLowerCase() === 'إلغاء') {
      session.state = null;
      await this.bot.sendMessage(chatId, 'تم إلغاء البحث.');
      return;
    }

    try {
      session.state = 'searching';
      
      const searchResult = await databaseService.getAds({
        search: searchText,
        limit: 10,
        status: 'active'
      });

      session.state = null;

      if (searchResult.data.length === 0) {
        await this.bot.sendMessage(chatId, 
          `لم يتم العثور على إعلانات تحتوي على: "${searchText}"`
        );
        return;
      }

      await this.bot.sendMessage(chatId, 
        `تم العثور على ${searchResult.data.length} إعلان يحتوي على: "${searchText}"`
      );

      for (const ad of searchResult.data.slice(0, 5)) {
        const adMessage = this.formatAdMessage(ad);
        await this.bot.sendMessage(chatId, adMessage, { parse_mode: 'HTML' });
      }

      if (searchResult.data.length > 5) {
        await this.bot.sendMessage(chatId, 
          `و ${searchResult.data.length - 5} إعلان آخر...`
        );
      }
    } catch (error) {
      session.state = null;
      logger.error('خطأ في البحث:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في البحث. حاول مرة أخرى.');
    }
  }

  async handleRequestsCommand(message, args) {
    const chatId = message.chat.id;
    const page = parseInt(args[0]) || 1;
    const limit = 5;

    try {
      const requestsResult = await databaseService.getRequests({
        page: page,
        limit: limit,
        status: 'active'
      });

      if (requestsResult.data.length === 0) {
        await this.bot.sendMessage(chatId, 'لا توجد طلبات عقار متاحة حالياً.');
        return;
      }

      for (const request of requestsResult.data) {
        const requestMessage = this.formatRequestMessage(request);
        await this.bot.sendMessage(chatId, requestMessage, { parse_mode: 'HTML' });
      }

      if (requestsResult.pages > page) {
        await this.bot.sendMessage(chatId, 
          `صفحة ${page} من ${requestsResult.pages}\n\nاكتب: /requests ${page + 1}`
        );
      }
    } catch (error) {
      logger.error('خطأ في عرض الطلبات:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في جلب الطلبات. حاول مرة أخرى لاحقاً.');
    }
  }

  async handleStatsCommand(message) {
    const chatId = message.chat.id;

    try {
      const stats = await databaseService.getDashboardStats();
      const dailyStats = await databaseService.getDailyStats(1);

      const statsMessage = `
📊 **إحصائيات النظام**

**إجمالي الإعلانات:**
• الكل: ${stats.total_ads}
• معلق: ${stats.pending_ads}
• معتمد: ${stats.approved_ads}
• مرفوض: ${stats.rejected_ads}

**الطلبات والمطابقات:**
• طلبات نشطة: ${stats.total_requests}
• مطابقات معلقة: ${stats.active_matches}

**المصادر والنشاط:**
• مصادر نشطة: ${stats.active_sources}
• إعلانات اليوم: ${stats.today_ads}
• مطابقات اليوم: ${stats.today_matches}

**آخر تحديث:** ${new Date().toLocaleString('ar-SA')}
      `;

      await this.bot.sendMessage(chatId, statsMessage, { parse_mode: 'Markdown' });
    } catch (error) {
      logger.error('خطأ في جلب الإحصائيات:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في جلب الإحصائيات. حاول مرة أخرى.');
    }
  }

  async handleCategoriesCommand(message) {
    const chatId = message.chat.id;

    try {
      const topCategories = await databaseService.getTopCategories();

      if (topCategories.length === 0) {
        await this.bot.sendMessage(chatId, 'لا توجد فئات متاحة حالياً.');
        return;
      }

      let categoriesMessage = '🏷️ **الفئات المتاحة:**\n\n';
      
      topCategories.forEach((category, index) => {
        categoriesMessage += `${index + 1}. ${category.category} (${category.count})\n`;
      });

      await this.bot.sendMessage(chatId, categoriesMessage, { parse_mode: 'Markdown' });
    } catch (error) {
      logger.error('خطأ في جلب الفئات:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في جلب الفئات. حاول مرة أخرى.');
    }
  }

  async handleLocationsCommand(message) {
    const chatId = message.chat.id;

    try {
      const topLocations = await databaseService.getTopLocations();

      if (topLocations.length === 0) {
        await this.bot.sendMessage(chatId, 'لا توجد مواقع متاحة حالياً.');
        return;
      }

      let locationsMessage = '📍 **المدن الشائعة:**\n\n';
      
      topLocations.forEach((location, index) => {
        locationsMessage += `${index + 1}. ${location.location_city} (${location.count})\n`;
      });

      await this.bot.sendMessage(chatId, locationsMessage, { parse_mode: 'Markdown' });
    } catch (error) {
      logger.error('خطأ في جلب المواقع:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ في جلب المواقع. حاول مرة أخرى.');
    }
  }

  async handleSettingsCommand(message) {
    const chatId = message.chat.id;
    const userId = message.from.id;

    const settingsMessage = `
⚙️ **إعدادات البوت**

**الخدمات المتاحة:**
• البحث في الإعلانات ✅
• عرض الطلبات ✅
• إحصائيات النظام ✅
• الإشعارات الفورية ✅

**الإشعارات:**
• إعلانات جديدة: متوقف
• مطابقات جديدة: متوقف
• إحصائيات يومية: متوقف

اكتب "تشغيل" أو "إيقاف" لتغيير الإعدادات.
    `;

    await this.bot.sendMessage(chatId, settingsMessage, { parse_mode: 'Markdown' });
  }

  async handleContactCommand(message) {
    const chatId = message.chat.id;

    const contactMessage = `
📞 **معلومات التواصل**

**الدعم الفني:**
• البريد الإلكتروني: support@realestate.com
• واتساب: +966501234567

**ساعات العمل:**
• الأحد - الخميس: 8:00 ص - 6:00 م
• الجمعة - السبت: 10:00 ص - 4:00 م

**تقرير المشاكل:**
إذا واجهت أي مشكلة، يرجى إرسال رسالة تفصيلية مع لقطة شاشة إن أمكن.

**ملاحظات:**
• البوت يعمل تلقائياً 24/7
• تم تصميم النظام لأتمتة إدارة الإعلانات العقارية
    `;

    await this.bot.sendMessage(chatId, contactMessage, { parse_mode: 'Markdown' });
  }

  async handleCallbackQuery(callbackQuery) {
    const chatId = callbackQuery.message.chat.id;
    const messageId = callbackQuery.message.message_id;
    const data = callbackQuery.data;

    await this.bot.answerCallbackQuery(callbackQuery.id);

    try {
      switch (data) {
        case 'search':
          await this.handleSearchCommand(callbackQuery.message, []);
          break;
        case 'ads':
          await this.handleAdsCommand(callbackQuery.message, []);
          break;
        case 'request':
          await this.handleRequestsCommand(callbackQuery.message, []);
          break;
        case 'stats':
          await this.handleStatsCommand(callbackQuery.message);
          break;
        case 'categories':
          await this.handleCategoriesCommand(callbackQuery.message);
          break;
        case 'locations':
          await this.handleLocationsCommand(callbackQuery.message);
          break;
        default:
          await this.bot.sendMessage(chatId, 'خيار غير متوفر.');
      }
    } catch (error) {
      logger.error('خطأ في معالجة callback query:', error);
      await this.bot.sendMessage(chatId, 'حدث خطأ. حاول مرة أخرى.');
    }
  }

  async handlePhoto(message) {
    const chatId = message.chat.id;
    const userName = message.from.username || message.from.first_name || 'مستخدم';

    await this.bot.sendMessage(chatId, 
      `شكراً ${userName} على الصورة، لكن البوت لا يدعم معالجة الصور حالياً.\n\n` +
      `يمكنك استخدام النص للبحث أو الاستفسار.`
    );
  }

  async handleDocument(message) {
    const chatId = message.chat.id;
    const userName = message.from.username || message.from.first_name || 'مستخدم';

    await this.bot.sendMessage(chatId, 
      `شكراً ${userName} على المستند، لكن البوت لا يدعم معالجة المستندات حالياً.\n\n` +
      `يمكنك استخدام النص للبحث أو الاستفسار.`
    );
  }

  async handleContact(message) {
    const chatId = message.chat.id;
    const contact = message.contact;
    const userName = contact.first_name || 'مستخدم';

    await this.bot.sendMessage(chatId, 
      `شكراً ${userName} على مشاركة معلومات الاتصال.\n\n` +
      `رقم الهاتف: ${contact.phone_number}\n` +
      `الاسم: ${contact.first_name} ${contact.last_name || ''}`
    );
  }

  async handleLocation(message) {
    const chatId = message.chat.id;
    const location = message.location;
    const userName = message.from.username || message.from.first_name || 'مستخدم';

    await this.bot.sendMessage(chatId, 
      `شكراً ${userName} على مشاركة الموقع.\n\n` +
      `الإحداثيات:\n` +
      `• خط العرض: ${location.latitude}\n` +
      `• خط الطول: ${location.longitude}\n\n` +
      `يمكنك استخدام هذه المعلومات في البحث عن عقارات في المنطقة.`
    );
  }

  formatAdMessage(ad) {
    let message = `<b>🏠 ${ad.category} - ${ad.property_type || 'عقار'}</b>\n\n`;
    
    if (ad.price_min) {
      message += `💰 السعر: ${ad.price_min.toLocaleString()} ${ad.price_currency}\n`;
    }
    
    if (ad.area_min) {
      message += `📐 المساحة: ${ad.area_min} ${ad.area_unit}\n`;
    }
    
    if (ad.location_city) {
      message += `📍 الموقع: ${ad.location_city}`;
      if (ad.location_area) {
        message += ` - ${ad.location_area}`;
      }
      message += `\n`;
    }
    
    if (ad.rooms_min) {
      message += `🏠 الغرف: ${ad.rooms_min}`;
      if (ad.rooms_max && ad.rooms_max !== ad.rooms_min) {
        message += `-${ad.rooms_max}`;
      }
      message += `\n`;
    }
    
    if (ad.text_processed) {
      const shortText = ad.text_processed.length > 200 ? 
        ad.text_processed.substring(0, 200) + '...' : 
        ad.text_processed;
      message += `\n📝 الوصف:\n${shortText}\n`;
    }
    
    if (ad.contact_phone) {
      message += `\n📞 التواصل: ${ad.contact_phone}`;
    }
    
    if (ad.ai_confidence) {
      message += `\n🤖 دقة الذكاء الاصطناعي: ${Math.round(ad.ai_confidence * 100)}%`;
    }

    return message;
  }

  formatRequestMessage(request) {
    let message = `<b>📋 طلب ${request.category}</b>\n\n`;
    
    if (request.title) {
      message += `<b>العنوان:</b> ${request.title}\n\n`;
    }
    
    if (request.property_type) {
      message += `🏠 نوع العقار: ${request.property_type}\n`;
    }
    
    if (request.budget_min || request.budget_max) {
      message += `💰 الميزانية: `;
      if (request.budget_min) {
        message += `من ${request.budget_min.toLocaleString()}`;
      }
      if (request.budget_max) {
        message += ` إلى ${request.budget_max.toLocaleString()}`;
      }
      message += ` ${request.budget_currency}\n`;
    }
    
    if (request.preferred_locations) {
      const locations = Array.isArray(request.preferred_locations) ? 
        request.preferred_locations : JSON.parse(request.preferred_locations || '[]');
      message += `📍 المواقع المفضلة: ${locations.join(', ')}\n`;
    }
    
    if (request.description) {
      const shortDesc = request.description.length > 200 ? 
        request.description.substring(0, 200) + '...' : 
        request.description;
      message += `\n📝 التفاصيل:\n${shortDesc}\n`;
    }
    
    if (request.priority) {
      const priorityEmojis = {
        'urgent': '🔥 عاجل',
        'high': '⚡ عالي',
        'medium': '📊 متوسط',
        'low': '📋 منخفض'
      };
      message += `\n🎯 الأولوية: ${priorityEmojis[request.priority] || request.priority}`;
    }

    return message;
  }

  async sendWelcomeMessage(chatId, userName) {
    const welcomeMessage = `
مرحباً ${userName}! 

اكتب /help لعرض جميع الأوامر المتاحة أو اختر من القائمة:
    `;

    await this.bot.sendMessage(chatId, welcomeMessage, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🔍 البحث', callback_data: 'search' },
            { text: '📋 الإعلانات', callback_data: 'ads' }
          ],
          [
            { text: '📊 الإحصائيات', callback_data: 'stats' },
            { text: '🏷️ الفئات', callback_data: 'categories' }
          ]
        ]
      }
    });
  }

  getUserSession(userId) {
    if (!this.userSessions.has(userId)) {
      this.userSessions.set(userId, {
        state: null,
        lastActivity: new Date(),
        data: {}
      });
    }
    return this.userSessions.get(userId);
  }

  async testConnection() {
    try {
      const botInfo = await this.bot.getMe();
      logger.info(`متصل ببوت تليجرام: ${botInfo.username} (ID: ${botInfo.id})`);
      return true;
    } catch (error) {
      throw new Error(`فشل في الاتصال ببوت تليجرام: ${error.message}`);
    }
  }

  async sendMessage(chatId, text, options = {}) {
    if (!this.isConnected) {
      throw new Error('خدمة تليجرام غير متصلة');
    }

    try {
      return await this.bot.sendMessage(chatId, text, options);
    } catch (error) {
      logger.error(`خطأ في إرسال رسالة تليجرام:`, error);
      throw error;
    }
  }

  async sendPhoto(chatId, photo, caption = '', options = {}) {
    if (!this.isConnected) {
      throw new Error('خدمة تليجرام غير متصلة');
    }

    try {
      return await this.bot.sendPhoto(chatId, photo, { caption, ...options });
    } catch (error) {
      logger.error(`خطأ في إرسال صورة تليجرام:`, error);
      throw error;
    }
  }

  async sendDocument(chatId, document, caption = '', options = {}) {
    if (!this.isConnected) {
      throw new Error('خدمة تليجرام غير متصلة');
    }

    try {
      return await this.bot.sendDocument(chatId, document, { caption, ...options });
    } catch (error) {
      logger.error(`خطأ في إرسال مستند تليجرام:`, error);
      throw error;
    }
  }

  async sendLocation(chatId, latitude, longitude, options = {}) {
    if (!this.isConnected) {
      throw new Error('خدمة تليجرام غير متصلة');
    }

    try {
      return await this.bot.sendLocation(chatId, latitude, longitude, options);
    } catch (error) {
      logger.error(`خطأ في إرسال موقع تليجرام:`, error);
      throw error;
    }
  }

  async notifyNewAd(ad) {
    if (!this.isConnected) return;

    try {
      const chatId = process.env.TELEGRAM_CHAT_ID;
      if (!chatId) return;

      const message = `
🆕 <b>إعلان جديد!</b>

<b>الفئة:</b> ${ad.category}
<b>النوع:</b> ${ad.property_type || 'عقار'}

${ad.price_min ? `<b>السعر:</b> ${ad.price_min.toLocaleString()} ${ad.price_currency}\n` : ''}
${ad.location_city ? `<b>الموقع:</b> ${ad.location_city}\n` : ''}

<b>الوصف:</b>
${ad.text_processed?.substring(0, 200) || ad.text_original?.substring(0, 200)}...

<b>دقة الذكاء الاصطناعي:</b> ${Math.round(ad.ai_confidence * 100)}%
      `;

      await this.bot.sendMessage(chatId, message, { parse_mode: 'HTML' });
    } catch (error) {
      logger.error('خطأ في إرسال إشعار إعلان جديد:', error);
    }
  }

  async notifyNewMatch(match) {
    if (!this.isConnected) return;

    try {
      const chatId = process.env.TELEGRAM_CHAT_ID;
      if (!chatId) return;

      const message = `
🎯 <b>مطابقة جديدة!</b>

<b>نقاط التطابق:</b> ${Math.round(match.match_score * 100)}%
<b>مستوى الثقة:</b> ${match.confidence_level}

<b>تفاصيل المطابقة:</b>
• النوع: ${match.match_type}
• الموقع: ${match.location_score > 0 ? 'مناسب' : 'غير مناسب'}
• السعر: ${match.price_score > 0 ? 'مناسب' : 'غير مناسب'}
• المساحة: ${match.area_score > 0 ? 'مناسبة' : 'غير مناسبة'}
      `;

      await this.bot.sendMessage(chatId, message, { parse_mode: 'HTML' });
    } catch (error) {
      logger.error('خطأ في إرسال إشعار مطابقة جديدة:', error);
    }
  }

  stop() {
    if (this.bot) {
      if (this.webhookUrl) {
        this.bot.deleteWebHook();
      } else {
        this.bot.stopPolling();
      }
    }
    
    this.isConnected = false;
    this.userSessions.clear();
    logger.info('تم إيقاف خدمة تليجرام');
  }

  isConnected() {
    return this.isConnected;
  }

  getStatus() {
    return {
      connected: this.isConnected,
      webhook: this.webhookUrl,
      sessions: this.userSessions.size,
      botInfo: this.bot ? this.bot.botInfo : null
    };
  }
}

module.exports = new TelegramService();