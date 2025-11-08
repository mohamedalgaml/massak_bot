const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const smartMatchService = require('../services/smartMatchService');
const databaseService = require('../services/databaseService');

const router = express.Router();

router.get('/smart/:requestId', async (req, res) => {
  try {
    const { requestId } = req.params;
    const matches = await smartMatchService.findMatchesForRequest(requestId);
    
    res.json({
      success: true,
      data: matches,
      message: `تم العثور على ${matches.length} مطابقة`
    });
  } catch (error) {
    logger.error('خطأ في البحث الذكي عن المطابقات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في البحث عن المطابقات'
    });
  }
});

router.post('/auto-match-all', async (req, res) => {
  try {
    const result = await smartMatchService.autoMatchAllRequests();
    
    res.json({
      success: true,
      data: { matches: result },
      message: `تمت المطابقة التلقائية بنجاح: ${result} مطابقة جديدة`
    });
  } catch (error) {
    logger.error('خطأ في المطابقة التلقائية:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في المطابقة التلقائية'
    });
  }
});

router.get('/statistics', async (req, res) => {
  try {
    const stats = await smartMatchService.getMatchStatistics();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('خطأ في جلب إحصائيات المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإحصائيات'
    });
  }
});

router.get('/smart-requests', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, hasMatches } = req.query;
    
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      whereClause += ` AND r.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (hasMatches !== undefined) {
      if (hasMatches === 'true') {
        whereClause += ` AND EXISTS (
          SELECT 1 FROM matches m 
          WHERE m.request_id = r.id 
          AND m.status = 'active'
        )`;
      } else {
        whereClause += ` AND NOT EXISTS (
          SELECT 1 FROM matches m 
          WHERE m.request_id = r.id 
          AND m.status = 'active'
        )`;
      }
    }

    const offset = (page - 1) * limit;

    const countQuery = `
      SELECT COUNT(*) as total FROM requests r ${whereClause}
    `;

    const dataQuery = `
      SELECT 
        r.*,
        u.name as requester_name,
        COUNT(m.id) as match_count,
        AVG(m.confidence_score) as avg_match_score,
        MAX(m.created_at) as last_match_date
      FROM requests r
      LEFT JOIN users u ON r.created_by = u.id
      LEFT JOIN matches m ON r.id = m.request_id AND m.status = 'active'
      ${whereClause}
      GROUP BY r.id, u.name
      ORDER BY 
        CASE WHEN AVG(m.confidence_score) IS NOT NULL THEN 0 ELSE 1 END,
        AVG(m.confidence_score) DESC NULLS LAST,
        r.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      databaseService.query(countQuery, params),
      databaseService.query(dataQuery, [...params, parseInt(limit), offset])
    ]);

    res.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(countResult.rows[0].total / limit),
        totalItems: countResult.rows[0].total,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الطلبات الذكية:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الطلبات'
    });
  }
});

router.get('/smart-ads', async (req, res) => {
  try {
    const { page = 1, limit = 20, status, propertyType, location } = req.query;
    
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      whereClause += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (propertyType) {
      whereClause += ` AND property_type ILIKE $${paramIndex}`;
      params.push(`%${propertyType}%`);
      paramIndex++;
    }

    if (location) {
      whereClause += ` AND location ILIKE $${paramIndex}`;
      params.push(`%${location}%`);
      paramIndex++;
    }

    const offset = (page - 1) * limit;

    const countQuery = `
      SELECT COUNT(*) as total FROM ads ${whereClause}
    `;

    const dataQuery = `
      SELECT 
        a.*,
        u.name as advertiser_name,
        COUNT(m.id) as match_count,
        AVG(m.confidence_score) as avg_match_score,
        MAX(m.created_at) as last_match_date
      FROM ads a
      LEFT JOIN users u ON a.created_by = u.id
      LEFT JOIN matches m ON a.id = m.ad_id AND m.status = 'active'
      ${whereClause}
      GROUP BY a.id, u.name
      ORDER BY 
        CASE WHEN AVG(m.confidence_score) IS NOT NULL THEN 0 ELSE 1 END,
        AVG(m.confidence_score) DESC NULLS LAST,
        a.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      databaseService.query(countQuery, params),
      databaseService.query(dataQuery, [...params, parseInt(limit), offset])
    ]);

    res.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(countResult.rows[0].total / limit),
        totalItems: countResult.rows[0].total,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب الإعلانات الذكية:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الإعلانات'
    });
  }
});

router.post('/analyze-match', [
  body('request_id').notEmpty().withMessage('معرف الطلب مطلوب'),
  body('ad_id').notEmpty().withMessage('معرف الإعلان مطلوب')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'البيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { request_id, ad_id } = req.body;
    
    const request = await smartMatchService.getRequestById(request_id);
    const ad = await smartMatchService.getAdById(ad_id);

    if (!request || !ad) {
      return res.status(404).json({
        success: false,
        error: 'الطلب أو الإعلان غير موجود'
      });
    }

    const matchScore = await smartMatchService.calculateMatchScore(request, ad);
    
    res.json({
      success: true,
      data: {
        request: {
          id: request.id,
          property_type: request.property_type,
          preferred_locations: request.preferred_locations,
          budget_min: request.budget_min,
          budget_max: request.budget_max,
          preferred_area_min: request.preferred_area_min,
          preferred_area_max: request.preferred_area_max
        },
        ad: {
          id: ad.id,
          property_type: ad.property_type,
          location: ad.location,
          price: ad.price,
          area: ad.area,
          description: ad.description?.substring(0, 200) + '...'
        },
        analysis: {
          score: matchScore.score,
          scores: matchScore.scores,
          details: matchScore.details,
          aiAnalysis: matchScore.aiAnalysis,
          matchType: smartMatchService.getMatchType(matchScore.score)
        }
      }
    });
  } catch (error) {
    logger.error('خطأ في تحليل المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تحليل المطابقة'
    });
  }
});

router.get('/recommendations/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 10 } = req.query;

    const query = `
      SELECT 
        m.*,
        r.property_type as request_type,
        r.preferred_locations,
        r.budget_min,
        r.budget_max,
        a.property_type as ad_type,
        a.location,
        a.price,
        a.area,
        a.description
      FROM matches m
      JOIN requests r ON m.request_id = r.id
      JOIN ads a ON m.ad_id = a.id
      WHERE m.status = 'active'
        AND m.confidence_score >= 0.7
        AND r.created_by = $1
        AND m.id NOT IN (
          SELECT match_id FROM user_match_interactions 
          WHERE user_id = $1 
          AND interaction_type IN ('viewed', 'contacted', 'rejected')
        )
      ORDER BY m.confidence_score DESC, m.created_at DESC
      LIMIT $2
    `;

    const result = await databaseService.query(query, [userId, parseInt(limit)]);
    
    const recommendations = result.rows.map(row => ({
      id: row.id,
      score: row.confidence_score,
      matchType: row.match_type,
      aiAnalysis: row.ai_analysis,
      matchDetails: row.match_details,
      request: {
        propertyType: row.request_type,
        preferredLocations: row.preferred_locations,
        budgetMin: row.budget_min,
        budgetMax: row.budget_max
      },
      ad: {
        propertyType: row.ad_type,
        location: row.location,
        price: row.price,
        area: row.area,
        description: row.description?.substring(0, 150) + '...'
      }
    }));

    res.json({
      success: true,
      data: recommendations,
      message: `تم العثور على ${recommendations.length} توصية`
    });
  } catch (error) {
    logger.error('خطأ في جلب التوصيات:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب التوصيات'
    });
  }
});

router.post('/user-interaction', [
  body('user_id').notEmpty().withMessage('معرف المستخدم مطلوب'),
  body('match_id').notEmpty().withMessage('معرف المطابقة مطلوب'),
  body('interaction_type').isIn(['viewed', 'contacted', 'rejected', 'favorited']).withMessage('نوع التفاعل غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: 'البيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { user_id, match_id, interaction_type, notes } = req.body;

    const query = `
      INSERT INTO user_match_interactions (
        user_id, match_id, interaction_type, notes, created_at
      )
      VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
      RETURNING *
    `;

    const result = await databaseService.query(query, [
      user_id, match_id, interaction_type, notes
    ]);

    res.json({
      success: true,
      data: result.rows[0],
      message: 'تم تسجيل التفاعل بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تسجيل تفاعل المستخدم:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في تسجيل التفاعل'
    });
  }
});

router.get('/performance', async (req, res) => {
  try {
    const { period = '30' } = req.query;
    
    const query = `
      SELECT 
        DATE_TRUNC('day', created_at) as date,
        COUNT(*) as total_matches,
        AVG(confidence_score) as avg_score,
        COUNT(CASE WHEN confidence_score >= 0.8 THEN 1 END) as high_quality_matches,
        COUNT(CASE WHEN confidence_score >= 0.6 AND confidence_score < 0.8 THEN 1 END) as medium_matches,
        COUNT(CASE WHEN confidence_score < 0.6 THEN 1 END) as low_matches
      FROM matches
      WHERE created_at >= CURRENT_DATE - INTERVAL '${period} days'
      GROUP BY DATE_TRUNC('day', created_at)
      ORDER BY date DESC
    `;

    const result = await databaseService.query(query);
    
    const performance = {
      period: parseInt(period),
      dailyStats: result.rows.map(row => ({
        date: row.date,
        totalMatches: parseInt(row.total_matches),
        avgScore: parseFloat(row.avg_score) || 0,
        highQualityMatches: parseInt(row.high_quality_matches),
        mediumMatches: parseInt(row.medium_matches),
        lowMatches: parseInt(row.low_matches),
        qualityRatio: (parseInt(row.high_quality_matches) / parseInt(row.total_matches) * 100) || 0
      })),
      summary: {
        totalMatches: result.rows.reduce((sum, row) => sum + parseInt(row.total_matches), 0),
        avgDailyMatches: result.rows.length > 0 ? 
          result.rows.reduce((sum, row) => sum + parseInt(row.total_matches), 0) / result.rows.length : 0,
        avgScore: result.rows.length > 0 ? 
          result.rows.reduce((sum, row) => sum + parseFloat(row.avg_score), 0) / result.rows.length : 0
      }
    };

    res.json({
      success: true,
      data: performance
    });
  } catch (error) {
    logger.error('خطأ في جلب أداء المطابقة:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب بيانات الأداء'
    });
  }
});

module.exports = router;