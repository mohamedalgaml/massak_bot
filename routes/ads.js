const express = require('express');
const { body, query, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');
const filtersService = require('../services/filtersService');
const aiService = require('../services/aiService');

const router = express.Router();

router.get('/', [
  query('page').optional().isInt({ min: 1 }).withMessage('رقم الصفحة يجب أن يكون أكبر من 0'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('الحد يجب أن يكون بين 1 و 100'),
  query('status').optional().isIn(['active', 'pending', 'rejected', 'published', 'all']).withMessage('حالة غير صحيحة'),
  query('category').optional().isString().withMessage('الفئة يجب أن تكون نص'),
  query('property_type').optional().isString().withMessage('نوع العقار يجب أن يكون نص'),
  query('location_city').optional().isString().withMessage('المدينة يجب أن تكون نص'),
  query('search').optional().isString().withMessage('البحث يجب أن يكون نص'),
  query('date_from').optional().isISO8601().withMessage('تاريخ البداية غير صحيح'),
  query('date_to').optional().isISO8601().withMessage('تاريخ النهاية غير صحيح'),
  query('min_price').optional().isNumeric().withMessage('السعر الأدنى يجب أن يكون رقم'),
  query('max_price').optional().isNumeric().withMessage('السعر الأعلى يجب أن يكون رقم')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const filters = {
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 20,
      status: req.query.status === 'all' ? undefined : req.query.status,
      category: req.query.category,
      property_type: req.query.property_type,
      location_city: req.query.location_city,
      search: req.query.search,
      date_from: req.query.date_from,
      date_to: req.query.date_to,
      min_price: req.query.min_price ? parseFloat(req.query.min_price) : undefined,
      max_price: req.query.max_price ? parseFloat(req.query.max_price) : undefined
    };

    const result = await databaseService.getAds(filters);

    res.json({
      success: true,
      data: result.data,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        pages: result.pages
      },
      filters: {
        total: result.total,
        hasNext: result.page < result.pages,
        hasPrev: result.page > 1
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الإعلانات:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإعلانات'
    });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const query = `
      SELECT a.*, s.name as source_name, s.type as source_type
      FROM ads a
      LEFT JOIN whatsapp_sources s ON a.source_id = s.id
      WHERE a.id = $1
    `;
    
    const result = await databaseService.query(query, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    logger.error('خطأ في جلب الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإعلان'
    });
  }
});

router.post('/', [
  body('source_id').isUUID().withMessage('معرف المصدر غير صحيح'),
  body('text_original').trim().isLength({ min: 10, max: 5000 }).withMessage('النص الأصلي مطلوب ويجب أن يكون 10 أحرف على الأقل'),
  body('category').optional().isString().withMessage('الفئة يجب أن تكون نص'),
  body('property_type').optional().isString().withMessage('نوع العقار يجب أن يكون نص'),
  body('listing_type').optional().isIn(['sale', 'rent']).withMessage('نوع العرض يجب أن يكون sale أو rent'),
  body('price_min').optional().isNumeric().withMessage('السعر الأدنى يجب أن يكون رقم'),
  body('price_max').optional().isNumeric().withMessage('السعر الأعلى يجب أن يكون رقم'),
  body('location_city').optional().isString().withMessage('المدينة يجب أن تكون نص'),
  body('contact_phone').optional().matches(/^[\+]?[0-9\s\-\(\)]+$/).withMessage('رقم الهاتف غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const adData = {
      ...req.body,
      created_at: new Date(),
      status: 'active',
      moderation_status: 'pending'
    };

    const aiAnalysis = await aiService.analyzeText(
      adData.text_original,
      adData.image_urls ? adData.image_urls[0] : null,
      true
    );

    const filterResult = await filtersService.filterAd({
      text_original: adData.text_original,
      category: adData.category || aiAnalysis.category,
      property_type: adData.property_type || aiAnalysis.propertyType,
      ai_confidence: aiAnalysis.confidence
    });

    if (filterResult.isAllowed) {
      adData.text_enhanced = aiAnalysis.enhancedText;
      adData.text_processed = aiAnalysis.processedText;
      adData.normalized_text = aiAnalysis.normalizedText;
      adData.category = adData.category || aiAnalysis.category;
      adData.property_type = adData.property_type || aiAnalysis.propertyType;
      adData.price_min = adData.price_min || aiAnalysis.priceMin;
      adData.price_max = adData.price_max || aiAnalysis.priceMax;
      adData.location_city = adData.location_city || aiAnalysis.locationCity;
      adData.location_area = aiAnalysis.locationArea;
      adData.location_neighborhood = aiAnalysis.locationNeighborhood;
      adData.rooms_min = aiAnalysis.roomsMin;
      adData.rooms_max = aiAnalysis.roomsMax;
      adData.bathrooms = aiAnalysis.bathrooms;
      adData.parking_spaces = aiAnalysis.parkingSpaces;
      adData.furnished = aiAnalysis.furnished;
      adData.features = aiAnalysis.features;
      adData.contact_phone = adData.contact_phone || aiAnalysis.contactPhone;
      adData.contact_whatsapp = aiAnalysis.contactWhatsapp;
      adData.contact_email = aiAnalysis.contactEmail;
      adData.ai_confidence = aiAnalysis.confidence;
      adData.ai_analysis = aiAnalysis.details;
      adData.moderation_status = filterResult.moderationStatus;
      adData.moderation_notes = filterResult.moderationNotes;
    } else {
      adData.moderation_status = 'rejected';
      adData.moderation_notes = filterResult.reason;
    }

    const ad = await databaseService.createAd(adData);

    if (global.io) {
      global.io.emit('new-ad', {
        id: ad.id,
        category: ad.category,
        text: ad.text_original,
        confidence: ad.ai_confidence,
        status: ad.moderation_status
      });
    }

    logger.info(`تم إنشاء إعلان جديد: ${ad.id}`);

    res.status(201).json({
      success: true,
      message: 'تم إنشاء الإعلان بنجاح',
      data: ad
    });
  } catch (error) {
    logger.error('خطأ في إنشاء الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إنشاء الإعلان'
    });
  }
});

router.put('/:id', [
  body('category').optional().isString().withMessage('الفئة يجب أن تكون نص'),
  body('property_type').optional().isString().withMessage('نوع العقار يجب أن يكون نص'),
  body('text_original').optional().trim().isLength({ min: 10, max: 5000 }).withMessage('النص الأصلي يجب أن يكون 10 أحرف على الأقل'),
  body('price_min').optional().isNumeric().withMessage('السعر الأدنى يجب أن يكون رقم'),
  body('price_max').optional().isNumeric().withMessage('السعر الأعلى يجب أن يكون رقم'),
  body('location_city').optional().isString().withMessage('المدينة يجب أن تكون نص'),
  body('contact_phone').optional().matches(/^[\+]?[0-9\s\-\(\)]+$/).withMessage('رقم الهاتف غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { id } = req.params;
    const updateData = req.body;

    if (updateData.text_original) {
      const aiAnalysis = await aiService.analyzeText(
        updateData.text_original,
        null,
        true
      );
      
      updateData.text_enhanced = aiAnalysis.enhancedText;
      updateData.text_processed = aiAnalysis.processedText;
      updateData.normalized_text = aiAnalysis.normalizedText;
      updateData.ai_confidence = aiAnalysis.confidence;
      updateData.ai_analysis = aiAnalysis.details;
    }

    const query = `
      UPDATE ads 
      SET ${Object.keys(updateData).map((key, index) => `${key} = $${index + 2}`).join(', ')}, 
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING *
    `;

    const result = await databaseService.query(query, [id, ...Object.values(updateData)]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }

    const ad = result.rows[0];

    if (global.io) {
      global.io.emit('ad-updated', {
        id: ad.id,
        changes: Object.keys(updateData)
      });
    }

    logger.info(`تم تحديث الإعلان: ${id}`);

    res.json({
      success: true,
      message: 'تم تحديث الإعلان بنجاح',
      data: ad
    });
  } catch (error) {
    logger.error('خطأ في تحديث الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحديث الإعلان'
    });
  }
});

router.patch('/:id/status', [
  body('status').isIn(['active', 'pending', 'rejected', 'published', 'archived']).withMessage('حالة غير صحيحة'),
  body('moderation_notes').optional().isString().withMessage('ملاحظات المراجعة يجب أن تكون نص')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { id } = req.params;
    const { status, moderation_notes } = req.body;

    const ad = await databaseService.updateAdStatus(
      id, 
      status, 
      moderation_notes, 
      req.user.userId
    );

    if (global.io) {
      global.io.emit('ad-status-changed', {
        id: ad.id,
        status: ad.status,
        moderation_status: ad.moderation_status
      });
    }

    logger.info(`تم تحديث حالة الإعلان: ${id} -> ${status}`);

    res.json({
      success: true,
      message: 'تم تحديث حالة الإعلان بنجاح',
      data: ad
    });
  } catch (error) {
    logger.error('خطأ في تحديث حالة الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحديث حالة الإعلان'
    });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const query = 'DELETE FROM ads WHERE id = $1 RETURNING id';
    const result = await databaseService.query(query, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }

    if (global.io) {
      global.io.emit('ad-deleted', { id: id });
    }

    logger.info(`تم حذف الإعلان: ${id}`);

    res.json({
      success: true,
      message: 'تم حذف الإعلان بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في حذف الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في حذف الإعلان'
    });
  }
});

router.post('/bulk-action', [
  body('action').isIn(['approve', 'reject', 'archive', 'delete']).withMessage('عملية غير صحيحة'),
  body('ids').isArray({ min: 1 }).withMessage('معرفات الإعلانات مطلوبة'),
  body('ids.*').isUUID().withMessage('معرف الإعلان غير صحيح'),
  body('notes').optional().isString().withMessage('الملاحظات يجب أن تكون نص')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { action, ids, notes } = req.body;
    const results = {
      success: [],
      failed: []
    };

    for (const id of ids) {
      try {
        let status;
        switch (action) {
          case 'approve':
            status = 'approved';
            break;
          case 'reject':
            status = 'rejected';
            break;
          case 'archive':
            status = 'archived';
            break;
          case 'delete':
            status = 'deleted';
            break;
        }

        if (action === 'delete') {
          const deleteQuery = 'DELETE FROM ads WHERE id = $1 RETURNING id';
          const deleteResult = await databaseService.query(deleteQuery, [id]);
          
          if (deleteResult.rows.length > 0) {
            results.success.push(id);
            if (global.io) {
              global.io.emit('ad-deleted', { id: id });
            }
          } else {
            results.failed.push({ id, error: 'الإعلان غير موجود' });
          }
        } else {
          const ad = await databaseService.updateAdStatus(id, status, notes, req.user.userId);
          results.success.push(id);
          
          if (global.io) {
            global.io.emit('ad-status-changed', {
              id: ad.id,
              status: ad.status,
              moderation_status: ad.moderation_status
            });
          }
        }
      } catch (error) {
        results.failed.push({ id, error: error.message });
      }
    }

    logger.info(`عملية مجمعة على ${ids.length} إعلان: ${action}`);

    res.json({
      success: true,
      message: `تمت العملية على ${results.success.length} من ${ids.length} إعلان`,
      data: results
    });
  } catch (error) {
    logger.error('خطأ في العملية المجمعة:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في العملية المجمعة'
    });
  }
});

router.get('/:id/analysis', async (req, res) => {
  try {
    const { id } = req.params;
    
    const query = 'SELECT ai_confidence, ai_analysis, text_original, text_enhanced FROM ads WHERE id = $1';
    const result = await databaseService.query(query, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }

    const ad = result.rows[0];

    if (global.io) {
      global.io.emit('ad-analyzed', { id: id });
    }

    res.json({
      success: true,
      data: {
        confidence: ad.ai_confidence,
        analysis: ad.ai_analysis,
        originalText: ad.text_original,
        enhancedText: ad.text_enhanced
      }
    });
  } catch (error) {
    logger.error('خطأ في تحليل الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحليل الإعلان'
    });
  }
});

router.post('/:id/reanalyze', async (req, res) => {
  try {
    const { id } = req.params;
    
    const query = 'SELECT text_original, image_urls FROM ads WHERE id = $1';
    const result = await databaseService.query(query, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'الإعلان غير موجود'
      });
    }

    const ad = result.rows[0];
    const aiAnalysis = await aiService.analyzeText(
      ad.text_original,
      ad.image_urls ? ad.image_urls[0] : null,
      true
    );

    const updateQuery = `
      UPDATE ads 
      SET text_enhanced = $1, text_processed = $2, normalized_text = $3,
          ai_confidence = $4, ai_analysis = $5, updated_at = CURRENT_TIMESTAMP
      WHERE id = $6
      RETURNING *
    `;

    const updateResult = await databaseService.query(updateQuery, [
      aiAnalysis.enhancedText,
      aiAnalysis.processedText,
      aiAnalysis.normalizedText,
      aiAnalysis.confidence,
      JSON.stringify(aiAnalysis.details),
      id
    ]);

    logger.info(`تم إعادة تحليل الإعلان: ${id}`);

    res.json({
      success: true,
      message: 'تم إعادة تحليل الإعلان بنجاح',
      data: {
        id: id,
        confidence: aiAnalysis.confidence,
        analysis: aiAnalysis.details,
        enhancedText: aiAnalysis.enhancedText
      }
    });
  } catch (error) {
    logger.error('خطأ في إعادة تحليل الإعلان:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إعادة تحليل الإعلان'
    });
  }
});

router.get('/stats/summary', [
  query('period').optional().isIn(['7d', '30d', '90d']).withMessage('فترة زمنية غير صحيحة')
], async (req, res) => {
  try {
    const period = req.query.period || '30d';
    const days = parseInt(period.replace('d', ''));
    
    const dailyStats = await databaseService.getDailyStats(days);
    const topCategories = await databaseService.getTopCategories();
    const topLocations = await databaseService.getTopLocations();

    const summary = {
      totalAds: dailyStats.reduce((sum, day) => sum + (day.ads_scraped || 0), 0),
      approvedAds: dailyStats.reduce((sum, day) => sum + (day.ads_approved || 0), 0),
      rejectedAds: dailyStats.reduce((sum, day) => sum + (day.ads_rejected || 0), 0),
      averageConfidence: 0,
      topCategories: topCategories.slice(0, 10),
      topLocations: topLocations.slice(0, 10),
      dailyTrend: dailyStats.map(day => ({
        date: day.date,
        total: day.ads_scraped || 0,
        approved: day.ads_approved || 0,
        rejected: day.ads_rejected || 0
      }))
    };

    const confidenceSum = dailyStats.reduce((sum, day) => {
      return sum + (day.avg_confidence || 0);
    }, 0);
    
    summary.averageConfidence = dailyStats.length > 0 ? 
      Math.round((confidenceSum / dailyStats.length) * 100) / 100 : 0;

    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات الإعلانات:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب إحصائيات الإعلانات'
    });
  }
});

module.exports = router;