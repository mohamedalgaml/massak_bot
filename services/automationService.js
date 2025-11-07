const cron = require('node-cron');
const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const aiService = require('./aiService');
const filtersService = require('./filtersService');
const whatsappService = require('./whatsappService');
const wordpressService = require('./wordpressService');
const notificationsService = require('./notificationsService');

class AutomationService {
  constructor() {
    this.isRunning = false;
    this.jobs = new Map();
    this.stats = {
      totalProcessed: 0,
      adsApproved: 0,
      adsRejected: 0,
      matchesFound: 0,
      notificationsSent: 0,
      lastProcessed: null
    };
  }

  async start() {
    try {
      this.isRunning = true;
      
      await this.setupCronJobs();
      await this.loadAutomationRules();
      
      logger.info('تم بدء خدمة الأتمتة بنجاح');
      return true;
    } catch (error) {
      logger.error('فشل في بدء خدمة الأتمتة:', error);
      this.isRunning = false;
      return false;
    }
  }

  stop() {
    try {
      this.isRunning = false;
      
      for (const [name, job] of this.jobs) {
        job.stop();
        logger.info(`تم إيقاف مهمة cron: ${name}`);
      }
      
      this.jobs.clear();
      logger.info('تم إيقاف خدمة الأتمتة');
    } catch (error) {
      logger.error('خطأ في إيقاف خدمة الأتمتة:', error);
    }
  }

  async setupCronJobs() {
    try {
      this.scheduleJob('scrape-whatsapp', '*/2 * * * *', this.scrapeWhatsAppSources);
      this.scheduleJob('process-ads', '*/5 * * * *', this.processPendingAds);
      this.scheduleJob('find-matches', '*/10 * * * *', this.findAutoMatches);
      this.scheduleJob('publish-approved', '*/15 * * * *', this.publishApprovedAds);
      this.scheduleJob('cleanup-data', '0 2 * * *', this.cleanupOldData);
      this.scheduleJob('update-stats', '0 1 * * *', this.updateDailyStats);
      this.scheduleJob('backup-data', '0 3 * * 0', this.backupData);
      this.scheduleJob('health-check', '*/30 * * * *', this.healthCheck);
      
      logger.info('تم جدولة جميع مهام الأتمتة');
    } catch (error) {
      logger.error('خطأ في جدولة المهام:', error);
      throw error;
    }
  }

  scheduleJob(name, schedule, task) {
    try {
      const job = cron.schedule(schedule, async () => {
        if (!this.isRunning) return;
        
        const startTime = Date.now();
        logger.info(`بدء تنفيذ المهمة: ${name}`);
        
        try {
          await task.call(this);
          const duration = Date.now() - startTime;
          logger.info(`تمت المهمة ${name} بنجاح (${duration}ms)`);
        } catch (error) {
          logger.error(`خطأ في تنفيذ المهمة ${name}:`, error);
          
          await this.logError('automation_task_failed', {
            taskName: name,
            error: error.message,
            stack: error.stack
          });
        }
      }, {
        scheduled: true,
        timezone: 'Asia/Riyadh'
      });
      
      this.jobs.set(name, job);
      logger.info(`تم جدولة المهمة: ${name} - ${schedule}`);
    } catch (error) {
      logger.error(`خطأ في جدولة المهمة ${name}:`, error);
    }
  }

  async scrapeWhatsAppSources() {
    try {
      const sources = await this.getActiveSourcesForScraping();
      
      for (const source of sources) {
        try {
          await this.processSource(source);
          
          await databaseService.query(
            'UPDATE whatsapp_sources SET last_scrape_at = CURRENT_TIMESTAMP WHERE id = $1',
            [source.id]
          );
        } catch (error) {
          logger.error(`خطأ في معالجة المصدر ${source.name}:`, error);
          
          await databaseService.query(
            'UPDATE whatsapp_sources SET error_count = error_count + 1 WHERE id = $1',
            [source.id]
          );
        }
      }
      
      this.stats.lastProcessed = new Date();
    } catch (error) {
      logger.error('خطأ في عملية سحب بيانات واتساب:', error);
      throw error;
    }
  }

  async getActiveSourcesForScraping() {
    const query = `
      SELECT ws.*, wss.session_name
      FROM whatsapp_sources ws
      JOIN whatsapp_sessions wss ON ws.session_id = wss.id
      WHERE ws.is_active = true 
        AND ws.auto_scrape = true
        AND (
          ws.last_scrape_at IS NULL 
          OR ws.last_scrape_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes'
        )
      ORDER BY ws.last_scrape_at ASC NULLS FIRST
      LIMIT 20
    `;
    
    const result = await databaseService.query(query);
    return result.rows;
  }

  async processSource(source) {
    try {
      const session = await whatsappService.getSessions();
      const activeSession = session.find(s => s.name === source.session_name && s.isConnected);
      
      if (!activeSession) {
        throw new Error(`الجلسة ${source.session_name} غير متصلة`);
      }

      const message = `مرحباً، هذا روبوت لأتمتة الإعلانات العقارية في المجموعة. سيتم سحب الإعلانات تلقائياً ومعالجتها.`;

      await whatsappService.sendMessage(source.session_name, source.jid, message);
      
      await this.delay(2000);
    } catch (error) {
      logger.error(`خطأ في معالجة المصدر ${source.name}:`, error);
      throw error;
    }
  }

  async processPendingAds() {
    try {
      const query = `
        SELECT a.*, s.name as source_name
        FROM ads a
        LEFT JOIN whatsapp_sources s ON a.source_id = s.id
        WHERE a.moderation_status = 'pending'
        ORDER BY a.created_at ASC
        LIMIT 50
      `;
      
      const result = await databaseService.query(query);
      const ads = result.rows;
      
      for (const ad of ads) {
        try {
          await this.processSingleAd(ad);
        } catch (error) {
          logger.error(`خطأ في معالجة الإعلان ${ad.id}:`, error);
        }
      }
      
      this.stats.totalProcessed += ads.length;
    } catch (error) {
      logger.error('خطأ في معالجة الإعلانات المعلقة:', error);
      throw error;
    }
  }

  async processSingleAd(ad) {
    try {
      const filterResult = await filtersService.filterAd(ad);
      
      if (filterResult.isAllowed) {
        const status = filterResult.moderationStatus;
        const notes = filterResult.moderationNotes;
        
        await databaseService.query(
          'UPDATE ads SET moderation_status = $1, moderation_notes = $2, moderation_at = CURRENT_TIMESTAMP WHERE id = $3',
          [status, notes, ad.id]
        );
        
        if (status === 'approved') {
          this.stats.adsApproved++;
          await this.executeAutoPublish(ad.id);
        } else if (status === 'rejected') {
          this.stats.adsRejected++;
        }
        
        if (global.io) {
          global.io.emit('ad-processed', {
            id: ad.id,
            status: status,
            confidence: ad.ai_confidence
          });
        }
      } else {
        await databaseService.query(
          'UPDATE ads SET status = $1, moderation_status = $2, moderation_notes = $3 WHERE id = $4',
          ['rejected', 'rejected', filterResult.reason, ad.id]
        );
        
        this.stats.adsRejected++;
      }
    } catch (error) {
      logger.error(`خطأ في معالجة الإعلان ${ad.id}:`, error);
      throw error;
    }
  }

  async findAutoMatches() {
    try {
      const approvedAds = await this.getUnmatchedApprovedAds();
      const activeRequests = await this.getActiveRequests();
      
      for (const ad of approvedAds) {
        for (const request of activeRequests) {
          try {
            const match = await this.calculateMatchScore(ad, request);
            
            if (match.score >= parseFloat(process.env.MATCHING_THRESHOLD || 0.75)) {
              await this.createMatch(ad, request, match);
              this.stats.matchesFound++;
            }
          } catch (error) {
            logger.error(`خطأ في حساب المطابقة للإعلان ${ad.id} والطلب ${request.id}:`, error);
          }
        }
      }
    } catch (error) {
      logger.error('خطأ في البحث عن المطابقات التلقائية:', error);
      throw error;
    }
  }

  async getUnmatchedApprovedAds() {
    const query = `
      SELECT DISTINCT a.*
      FROM ads a
      LEFT JOIN matches m ON a.id = m.ad_id
      WHERE a.moderation_status = 'approved' 
        AND a.status = 'active'
        AND m.id IS NULL
        AND a.created_at >= CURRENT_DATE - INTERVAL '30 days'
      ORDER BY a.created_at DESC
      LIMIT 100
    `;
    
    const result = await databaseService.query(query);
    return result.rows;
  }

  async getActiveRequests() {
    const query = `
      SELECT *
      FROM requests
      WHERE status = 'active' 
        AND auto_match = true
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
      ORDER BY priority DESC, created_at DESC
      LIMIT 50
    `;
    
    const result = await databaseService.query(query);
    return result.rows;
  }

  async calculateMatchScore(ad, request) {
    let score = 0;
    const details = {
      location_score: 0,
      price_score: 0,
      area_score: 0,
      feature_score: 0,
      property_type_score: 0,
      category_score: 0
    };

    try {
      if (ad.category === request.category) {
        score += 0.3;
        details.category_score = 0.3;
      }

      if (ad.property_type === request.property_type) {
        score += 0.2;
        details.property_type_score = 0.2;
      }

      if (ad.location_city && request.preferred_locations) {
        const locations = Array.isArray(request.preferred_locations) ? 
          request.preferred_locations : JSON.parse(request.preferred_locations || '[]');
        
        if (locations.includes(ad.location_city)) {
          score += 0.25;
          details.location_score = 0.25;
        } else if (ad.location_city && ad.location_city.toLowerCase().includes('الرياض') && 
                  locations.some(loc => loc.toLowerCase().includes('الرياض'))) {
          score += 0.15;
          details.location_score = 0.15;
        }
      }

      if (ad.price_min && request.budget_min && request.budget_max) {
        if (ad.price_min >= request.budget_min && ad.price_min <= request.budget_max) {
          score += 0.15;
          details.price_score = 0.15;
        } else if (ad.price_min <= request.budget_max * 1.1) {
          score += 0.1;
          details.price_score = 0.1;
        }
      }

      if (ad.area_min && request.area_min && request.area_max) {
        if (ad.area_min >= request.area_min && ad.area_min <= request.area_max) {
          score += 0.1;
          details.area_score = 0.1;
        }
      }

      if (ad.features && request.required_features) {
        const adFeatures = Array.isArray(ad.features) ? ad.features : JSON.parse(ad.features || '[]');
        const reqFeatures = Array.isArray(request.required_features) ? request.required_features : 
          JSON.parse(request.required_features || '[]');
        
        const matchingFeatures = adFeatures.filter(feature => 
          reqFeatures.some(reqFeature => 
            feature.toLowerCase().includes(reqFeature.toLowerCase()) ||
            reqFeature.toLowerCase().includes(feature.toLowerCase())
          )
        );
        
        if (matchingFeatures.length > 0) {
          const featureScore = Math.min(0.1, matchingFeatures.length * 0.02);
          score += featureScore;
          details.feature_score = featureScore;
        }
      }

      const confidenceLevel = score >= 0.8 ? 'very_high' : 
                             score >= 0.6 ? 'high' : 
                             score >= 0.4 ? 'medium' : 'low';

      return {
        score: Math.min(score, 1.0),
        confidence: confidenceLevel,
        details: details
      };
    } catch (error) {
      logger.error('خطأ في حساب نقاط المطابقة:', error);
      return {
        score: 0,
        confidence: 'low',
        details: details
      };
    }
  }

  async createMatch(ad, request, matchData) {
    try {
      const matchResult = await databaseService.createMatch({
        ad_id: ad.id,
        request_id: request.id,
        match_type: this.determineMatchType(matchData.details),
        match_score: matchData.score,
        confidence_level: matchData.confidence,
        location_score: matchData.details.location_score,
        price_score: matchData.details.price_score,
        area_score: matchData.details.area_score,
        feature_score: matchData.details.feature_score,
        property_type_score: matchData.details.property_type_score,
        match_details: {
          ad_summary: {
            id: ad.id,
            category: ad.category,
            property_type: ad.property_type,
            price_min: ad.price_min,
            location_city: ad.location_city
          },
          request_summary: {
            id: request.id,
            title: request.title,
            category: request.category,
            budget_min: request.budget_min,
            preferred_locations: request.preferred_locations
          },
          match_reasons: this.generateMatchReasons(matchData.details)
        }
      });

      if (global.io) {
        global.io.emit('new-match', {
          id: matchResult.id,
          adId: ad.id,
          requestId: request.id,
          score: matchData.score,
          confidence: matchData.confidence
        });
      }

      return matchResult;
    } catch (error) {
      logger.error('خطأ في إنشاء المطابقة:', error);
      throw error;
    }
  }

  determineMatchType(details) {
    const scores = [
      { type: 'location', score: details.location_score },
      { type: 'price', score: details.price_score },
      { type: 'area', score: details.area_score },
      { type: 'features', score: details.feature_score },
      { type: 'property_type', score: details.property_type_score },
      { type: 'category', score: details.category_score }
    ];

    const maxScore = scores.reduce((max, current) => 
      current.score > max.score ? current : max
    );

    return maxScore.type;
  }

  generateMatchReasons(details) {
    const reasons = [];

    if (details.location_score > 0) {
      reasons.push('الموقع مناسب');
    }
    if (details.price_score > 0) {
      reasons.push('السعر مناسب');
    }
    if (details.area_score > 0) {
      reasons.push('المساحة مناسبة');
    }
    if (details.feature_score > 0) {
      reasons.push('الميزات مناسبة');
    }
    if (details.property_type_score > 0) {
      reasons.push('نوع العقار مناسب');
    }
    if (details.category_score > 0) {
      reasons.push('نفس الفئة');
    }

    return reasons;
  }

  async publishApprovedAds() {
    try {
      const query = `
        SELECT a.*, pa.wordpress_account_id
        FROM ads a
        LEFT JOIN published_ads pa ON a.id = pa.ad_id
        WHERE a.moderation_status = 'approved'
          AND a.status = 'active'
          AND pa.id IS NULL
          AND a.published_at IS NULL
        ORDER BY a.created_at ASC
        LIMIT 20
      `;
      
      const result = await databaseService.query(query);
      const ads = result.rows;
      
      for (const ad of ads) {
        try {
          await this.publishAdToWordPress(ad);
        } catch (error) {
          logger.error(`خطأ في نشر الإعلان ${ad.id}:`, error);
        }
      }
    } catch (error) {
      logger.error('خطأ في نشر الإعلانات المعتمدة:', error);
      throw error;
    }
  }

  async publishAdToWordPress(ad) {
    try {
      const wordpressAccounts = await this.getActiveWordpressAccounts();
      
      for (const account of wordpressAccounts) {
        try {
          const postResult = await wordpressService.createPost(
            account,
            this.formatAdForWordpress(ad),
            this.determinePostCategory(ad, account)
          );

          if (postResult.success) {
            await databaseService.query(`
              INSERT INTO published_ads (ad_id, wordpress_account_id, wordpress_post_id, post_url, publish_status, published_at)
              VALUES ($1, $2, $3, $4, $5, $6)
            `, [ad.id, account.id, postResult.postId, postResult.url, 'published', new Date()]);

            await databaseService.query(
              'UPDATE ads SET published_at = CURRENT_TIMESTAMP WHERE id = $1',
              [ad.id]
            );

            logger.info(`تم نشر الإعلان ${ad.id} على WordPress`);
            break;
          }
        } catch (error) {
          logger.error(`خطأ في نشر الإعلان على حساب ${account.name}:`, error);
        }
      }
    } catch (error) {
      logger.error('خطأ في نشر الإعلان على WordPress:', error);
      throw error;
    }
  }

  async getActiveWordpressAccounts() {
    const query = `
      SELECT * FROM wordpress_accounts
      WHERE is_active = true
      ORDER BY last_used_at ASC NULLS FIRST
    `;
    
    const result = await databaseService.query(query);
    return result.rows;
  }

  formatAdForWordpress(ad) {
    const priceText = ad.price_min ? `${ad.price_min.toLocaleString()} ${ad.price_currency}` : '';
    const areaText = ad.area_min ? `${ad.area_min} ${ad.area_unit}` : '';
    const locationText = [ad.location_city, ad.location_area].filter(Boolean).join(' - ');
    
    let content = `<h3>${ad.text_enhanced || ad.text_original}</h3>`;
    
    if (priceText) {
      content += `<p><strong>السعر:</strong> ${priceText}</p>`;
    }
    
    if (areaText) {
      content += `<p><strong>المساحة:</strong> ${areaText}</p>`;
    }
    
    if (locationText) {
      content += `<p><strong>الموقع:</strong> ${locationText}</p>`;
    }
    
    if (ad.contact_phone) {
      content += `<p><strong>رقم التواصل:</strong> ${ad.contact_phone}</p>`;
    }
    
    if (ad.features && ad.features.length > 0) {
      const features = Array.isArray(ad.features) ? ad.features : JSON.parse(ad.features || '[]');
      content += `<p><strong>المميزات:</strong> ${features.join(' - ')}</p>`;
    }

    return {
      title: `${ad.category} - ${ad.property_type || 'عقار'}`,
      content: content,
      status: 'publish',
      excerpt: ad.text_processed?.substring(0, 160) || ''
    };
  }

  determinePostCategory(ad, account) {
    if (account.category_name) {
      return account.category_name;
    }
    
    return ad.category || 'عام';
  }

  async executeAutoPublish(adId) {
    try {
      const autoPublishEnabled = process.env.AUTO_PUBLISH_ENABLED === 'true';
      
      if (!autoPublishEnabled) {
        return;
      }

      await this.publishAdToWordPressById(adId);
    } catch (error) {
      logger.error('خطأ في تنفيذ النشر التلقائي:', error);
    }
  }

  async publishAdToWordPressById(adId) {
    const query = 'SELECT * FROM ads WHERE id = $1 AND moderation_status = $2';
    const result = await databaseService.query(query, [adId, 'approved']);
    
    if (result.rows.length === 0) {
      throw new Error('الإعلان غير موجود أو غير معتمد');
    }

    await this.publishAdToWordPress(result.rows[0]);
  }

  async cleanupOldData() {
    try {
      const retentionDays = parseInt(process.env.DATA_RETENTION_DAYS) || 30;
      
      await databaseService.query(`
        DELETE FROM ads 
        WHERE status = 'rejected' 
          AND created_at < CURRENT_TIMESTAMP - INTERVAL '${retentionDays} days'
      `);
      
      await databaseService.query(`
        DELETE FROM matches 
        WHERE status IN ('rejected', 'completed') 
          AND created_at < CURRENT_TIMESTAMP - INTERVAL '${retentionDays} days'
      `);
      
      await databaseService.query(`
        DELETE FROM system_logs 
        WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '${retentionDays} days'
      `);
      
      await databaseService.query(`
        DELETE FROM notifications 
        WHERE status = 'read' 
          AND read_at < CURRENT_TIMESTAMP - INTERVAL '${retentionDays} days'
      `);
      
      logger.info('تم تنظيف البيانات القديمة');
    } catch (error) {
      logger.error('خطأ في تنظيف البيانات:', error);
      throw error;
    }
  }

  async updateDailyStats() {
    try {
      const today = new Date().toISOString().split('T')[0];
      
      const stats = await databaseService.getDashboardStats();
      
      await databaseService.query(`
        INSERT INTO daily_statistics (date, ads_scraped, ads_approved, ads_rejected, 
                                    requests_created, matches_found, matches_accepted,
                                    active_sources, active_users, notifications_sent,
                                    api_calls, errors_count)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (date) DO UPDATE SET
          ads_scraped = EXCLUDED.ads_scraped,
          ads_approved = EXCLUDED.ads_approved,
          ads_rejected = EXCLUDED.ads_rejected,
          requests_created = EXCLUDED.requests_created,
          matches_found = EXCLUDED.matches_found,
          matches_accepted = EXCLUDED.matches_accepted,
          active_sources = EXCLUDED.active_sources,
          active_users = EXCLUDED.active_users,
          notifications_sent = EXCLUDED.notifications_sent,
          api_calls = EXCLUDED.api_calls,
          errors_count = EXCLUDED.errors_count
      `, [
        today,
        stats.total_ads,
        stats.approved_ads,
        stats.rejected_ads,
        0,
        0,
        0,
        stats.active_sources,
        0,
        0,
        0,
        0
      ]);
      
      logger.info('تم تحديث الإحصائيات اليومية');
    } catch (error) {
      logger.error('خطأ في تحديث الإحصائيات:', error);
      throw error;
    }
  }

  async backupData() {
    try {
      const backupService = require('./backupService');
      const backupResult = await backupService.createBackup();
      
      if (backupResult.success) {
        await databaseService.query(`
          INSERT INTO backup_history (backup_type, file_path, file_size, tables_included, status)
          VALUES ($1, $2, $3, $4, $5)
        `, [
          'automated',
          backupResult.filePath,
          backupResult.fileSize,
          JSON.stringify(backupResult.tables),
          'completed'
        ]);
        
        logger.info('تم إنشاء نسخة احتياطية تلقائية');
      }
    } catch (error) {
      logger.error('خطأ في إنشاء النسخة الاحتياطية:', error);
      
      await databaseService.query(`
        INSERT INTO backup_history (backup_type, status, error_message)
        VALUES ($1, $2, $3)
      `, ['automated', 'failed', error.message]);
    }
  }

  async healthCheck() {
    try {
      const health = {
        service: 'automation',
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        jobs: {},
        stats: this.stats
      };
      
      for (const [name, job] of this.jobs) {
        health.jobs[name] = {
          running: job.getStatus() === 'scheduled',
          lastRun: new Date().toISOString()
        };
      }
      
      if (global.io) {
        global.io.emit('health-check', health);
      }
      
      return health;
    } catch (error) {
      logger.error('خطأ في فحص الصحة:', error);
      return {
        service: 'automation',
        status: 'error',
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  async loadAutomationRules() {
    try {
      const query = `
        SELECT * FROM automation_rules
        WHERE is_active = true
        ORDER BY created_at DESC
      `;
      
      const result = await databaseService.query(query);
      const rules = result.rows;
      
      for (const rule of rules) {
        try {
          await this.executeAutomationRule(rule);
        } catch (error) {
          logger.error(`خطأ في تنفيذ قاعدة الأتمتة ${rule.name}:`, error);
        }
      }
      
      logger.info(`تم تحميل ${rules.length} قاعدة أتمتة`);
    } catch (error) {
      logger.error('خطأ في تحميل قواعد الأتمتة:', error);
    }
  }

  async executeAutomationRule(rule) {
    try {
      const trigger = JSON.parse(rule.trigger_conditions);
      const actions = JSON.parse(rule.actions);
      
      switch (rule.trigger_type) {
        case 'ad_approved':
          if (trigger.moderation_status === 'approved') {
            await this.executeActions(actions);
          }
          break;
          
        case 'new_match':
          if (trigger.match_score && trigger.match_score.min) {
            const score = trigger.match_score.min;
            const query = `
              SELECT COUNT(*) as count FROM matches 
              WHERE match_score >= $1 AND created_at >= CURRENT_DATE
            `;
            const result = await databaseService.query(query, [score]);
            const count = parseInt(result.rows[0].count);
            
            if (count === 1) {
              await this.executeActions(actions);
            }
          }
          break;
      }
      
      await databaseService.query(
        'UPDATE automation_rules SET execution_count = execution_count + 1, last_execution = CURRENT_TIMESTAMP WHERE id = $1',
        [rule.id]
      );
    } catch (error) {
      logger.error(`خطأ في تنفيذ قاعدة الأتمتة ${rule.name}:`, error);
    }
  }

  async executeActions(actions) {
    for (const action of actions) {
      try {
        switch (action.type) {
          case 'wordpress_publish':
            if (action.delay) {
              await this.delay(action.delay);
            }
            break;
            
          case 'send_notification':
            await notificationsService.createNotification({
              type: 'automation',
              title: 'عملية أتمتة',
              message: `تم تنفيذ عملية أتمتة تلقائية`,
              recipient_type: 'all',
              channel: action.channel || 'in_app'
            });
            break;
            
          case 'update_status':
            if (action.target && action.status) {
              await databaseService.query(
                `UPDATE ${action.target} SET status = $1 WHERE created_at >= CURRENT_DATE - INTERVAL '1 day'`,
                [action.status]
              );
            }
            break;
        }
      } catch (error) {
        logger.error(`خطأ في تنفيذ الإجراء ${action.type}:`, error);
      }
    }
  }

  async logError(category, details) {
    try {
      await databaseService.query(`
        INSERT INTO system_logs (level, category, message, details, created_at)
        VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
      `, ['error', category, 'خطأ في خدمة الأتمتة', JSON.stringify(details)]);
    } catch (error) {
      logger.error('خطأ في تسجيل الخطأ:', error);
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  isRunning() {
    return this.isRunning;
  }

  getStats() {
    return { ...this.stats };
  }

  getJobs() {
    const jobsInfo = {};
    for (const [name, job] of this.jobs) {
      jobsInfo[name] = {
        status: job.getStatus(),
        running: this.isRunning
      };
    }
    return jobsInfo;
  }
}

module.exports = new AutomationService();