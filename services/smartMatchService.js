const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const aiService = require('./aiService');
const notificationsService = require('./notificationsService');

class SmartMatchService {
  constructor() {
    this.matchTypes = {
      EXACT: 'exact',
      HIGH: 'high',
      MEDIUM: 'medium',
      LOW: 'low',
      POSSIBLE: 'possible'
    };

    this.propertyTypes = [
      'apartment', 'villa', 'house', 'office', 'shop', 'warehouse', 
      'land', 'plot', 'building', 'floor', 'room', 'studio'
    ];

    this.areas = {
      'الرياض': ['الرياض', 'الرياض المدينة', 'الرياض البلد'],
      'جدة': ['جدة', 'جدة البلد', 'جدة الشمالية', 'جدة الجنوبية'],
      'الدمام': ['الدمام', 'الدمام الشرقية', 'الدمام الغربية'],
      'مكة': ['مكة', 'مكة المكرمة', 'مكة البلد'],
      'المدينة': ['المدينة', 'المدينة المنورة', 'المدينة البلد']
    };

    this.weightConfig = {
      propertyType: 25,
      location: 30,
      price: 20,
      area: 15,
      features: 10
    };
  }

  async findMatchesForRequest(requestId) {
    try {
      logger.info(`بدء البحث عن مطابقات للطلب: ${requestId}`);

      const request = await this.getRequestById(requestId);
      if (!request) {
        throw new Error(`الطلب غير موجود: ${requestId}`);
      }

      const candidates = await this.getPotentialMatches(request);
      const matches = [];

      for (const candidate of candidates) {
        const matchScore = await this.calculateMatchScore(request, candidate);
        
        if (matchScore.score >= 0.6) {
          const match = await this.createSmartMatch({
            requestId: requestId,
            adId: candidate.id,
            score: matchScore.score,
            matchType: this.getMatchType(matchScore.score),
            details: matchScore.details,
            aiAnalysis: matchScore.aiAnalysis
          });

          matches.push(match);
        }
      }

      if (matches.length > 0) {
        await this.sendMatchNotifications(requestId, matches);
      }

      logger.info(`تم العثور على ${matches.length} مطابقة للطلب: ${requestId}`);
      return matches;

    } catch (error) {
      logger.error('خطأ في البحث عن المطابقات:', error);
      throw error;
    }
  }

  async getRequestById(requestId) {
    try {
      const query = `
        SELECT * FROM requests WHERE id = $1 AND status = 'active'
      `;
      const result = await databaseService.query(query, [requestId]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('خطأ في جلب تفاصيل الطلب:', error);
      throw error;
    }
  }

  async getPotentialMatches(request) {
    try {
      let whereClause = 'WHERE status = "active" AND is_published = true';
      const params = [];
      let paramIndex = 1;

      if (request.property_type) {
        whereClause += ` AND property_type = $${paramIndex}`;
        params.push(request.property_type);
        paramIndex++;
      }

      if (request.preferred_locations) {
        whereClause += ` AND location ILIKE ANY($${paramIndex})`;
        params.push(request.preferred_locations.split(',').map(loc => `%${loc}%`));
        paramIndex++;
      }

      if (request.budget_min || request.budget_max) {
        if (request.budget_min) {
          whereClause += ` AND price >= $${paramIndex}`;
          params.push(request.budget_min);
          paramIndex++;
        }
        if (request.budget_max) {
          whereClause += ` AND price <= $${paramIndex}`;
          params.push(request.budget_max);
          paramIndex++;
        }
      }

      if (request.preferred_area_min || request.preferred_area_max) {
        if (request.preferred_area_min) {
          whereClause += ` AND area >= $${paramIndex}`;
          params.push(request.preferred_area_min);
          paramIndex++;
        }
        if (request.preferred_area_max) {
          whereClause += ` AND area <= $${paramIndex}`;
          paramIndex++;
        }
      }

      const query = `
        SELECT * FROM ads ${whereClause}
        ORDER BY created_at DESC
        LIMIT 100
      `;

      const result = await databaseService.query(query, params);
      return result.rows;

    } catch (error) {
      logger.error('خطأ في جلب المطابقات المحتملة:', error);
      throw error;
    }
  }

  async calculateMatchScore(request, candidate) {
    const scores = {
      propertyType: 0,
      location: 0,
      price: 0,
      area: 0,
      features: 0
    };

    const details = {
      propertyType: {},
      location: {},
      price: {},
      area: {},
      features: {}
    };

    scores.propertyType = this.calculatePropertyTypeScore(request, candidate, details);
    scores.location = this.calculateLocationScore(request, candidate, details);
    scores.price = this.calculatePriceScore(request, candidate, details);
    scores.area = this.calculateAreaScore(request, candidate, details);
    scores.features = this.calculateFeaturesScore(request, candidate, details);

    const totalScore = (
      scores.propertyType * this.weightConfig.propertyType +
      scores.location * this.weightConfig.location +
      scores.price * this.weightConfig.price +
      scores.area * this.weightConfig.area +
      scores.features * this.weightConfig.features
    ) / 100;

    const aiAnalysis = await this.getAIAnalysis(request, candidate, totalScore);

    return {
      score: Math.min(totalScore, 1),
      scores,
      details,
      aiAnalysis
    };
  }

  calculatePropertyTypeScore(request, candidate, details) {
    const requestType = (request.property_type || '').toLowerCase();
    const candidateType = (candidate.property_type || '').toLowerCase();

    if (requestType === candidateType) {
      details.propertyType.match = 'نفس نوع العقار';
      return 1.0;
    }

    const similarTypes = {
      'villa': ['house', 'apartment'],
      'apartment': ['villa', 'house', 'studio'],
      'office': ['shop', 'commercial'],
      'shop': ['office', 'commercial'],
      'land': ['plot']
    };

    if (similarTypes[requestType]?.includes(candidateType)) {
      details.propertyType.match = 'نوع عقار مشابه';
      return 0.7;
    }

    details.propertyType.match = 'نوع عقار مختلف';
    return 0.3;
  }

  calculateLocationScore(request, candidate, details) {
    const requestLocations = this.normalizeLocations(request.preferred_locations);
    const candidateLocation = (candidate.location || '').toLowerCase();

    let maxScore = 0;
    let matchInfo = '';

    for (const reqLoc of requestLocations) {
      const similarity = this.calculateLocationSimilarity(reqLoc, candidateLocation);
      
      if (similarity > maxScore) {
        maxScore = similarity;
        
        if (similarity >= 0.9) {
          matchInfo = `موقع متطابق: ${reqLoc}`;
        } else if (similarity >= 0.7) {
          matchInfo = `موقع قريب: ${reqLoc}`;
        } else if (similarity >= 0.5) {
          matchInfo = `موقع مشابه: ${reqLoc}`;
        } else {
          matchInfo = `موقع مختلف`;
        }
      }
    }

    details.location.match = matchInfo;
    return maxScore;
  }

  normalizeLocations(locationString) {
    if (!locationString) return [];
    
    return locationString
      .split(',')
      .map(loc => loc.trim().toLowerCase())
      .filter(loc => loc.length > 0);
  }

  calculateLocationSimilarity(loc1, loc2) {
    loc1 = loc1.toLowerCase();
    loc2 = loc2.toLowerCase();

    if (loc1 === loc2) return 1.0;

    for (const [mainArea, subAreas] of Object.entries(this.areas)) {
      if (loc1.includes(mainArea) && loc2.includes(mainArea)) {
        return 0.8;
      }
      
      if (subAreas.some(sub => loc1.includes(sub) && loc2.includes(sub))) {
        return 0.9;
      }
    }

    const words1 = loc1.split(' ');
    const words2 = loc2.split(' ');
    const commonWords = words1.filter(word => words2.includes(word));
    
    return commonWords.length / Math.max(words1.length, words2.length);
  }

  calculatePriceScore(request, candidate, details) {
    const requestMin = parseFloat(request.budget_min) || 0;
    const requestMax = parseFloat(request.budget_max) || Infinity;
    const candidatePrice = parseFloat(candidate.price) || 0;

    if (candidatePrice >= requestMin && candidatePrice <= requestMax) {
      details.price.match = `السعر ضمن الميزانية: ${candidatePrice}`;
      return 1.0;
    }

    let score = 0.5;
    let matchInfo = '';

    if (candidatePrice < requestMin) {
      const difference = ((requestMin - candidatePrice) / requestMin) * 100;
      if (difference <= 10) {
        score = 0.8;
        matchInfo = `السعر أقل من الميزانية بـ ${difference.toFixed(1)}%`;
      } else {
        score = 0.6;
        matchInfo = `السعر أقل بكثير من الميزانية`;
      }
    } else if (candidatePrice > requestMax) {
      const difference = ((candidatePrice - requestMax) / requestMax) * 100;
      if (difference <= 10) {
        score = 0.8;
        matchInfo = `السعر أعلى من الميزانية بـ ${difference.toFixed(1)}%`;
      } else {
        score = 0.4;
        matchInfo = `السعر أعلى بكثير من الميزانية`;
      }
    }

    details.price.match = matchInfo;
    return score;
  }

  calculateAreaScore(request, candidate, details) {
    const requestMin = parseFloat(request.preferred_area_min) || 0;
    const requestMax = parseFloat(request.preferred_area_max) || Infinity;
    const candidateArea = parseFloat(candidate.area) || 0;

    if (candidateArea >= requestMin && candidateArea <= requestMax) {
      details.area.match = `المساحة مناسبة: ${candidateArea} متر`;
      return 1.0;
    }

    let score = 0.6;
    let matchInfo = '';

    if (candidateArea < requestMin) {
      const difference = ((requestMin - candidateArea) / requestMin) * 100;
      if (difference <= 15) {
        score = 0.8;
        matchInfo = `المساحة أصغر قليلاً: ${candidateArea} متر`;
      } else {
        score = 0.5;
        matchInfo = `المساحة أصغر بكثير: ${candidateArea} متر`;
      }
    } else if (candidateArea > requestMax) {
      const difference = ((candidateArea - requestMax) / requestMax) * 100;
      if (difference <= 20) {
        score = 0.8;
        matchInfo = `المساحة أكبر قليلاً: ${candidateArea} متر`;
      } else {
        score = 0.5;
        matchInfo = `المساحة أكبر بكثير: ${candidateArea} متر`;
      }
    }

    details.area.match = matchInfo;
    return score;
  }

  calculateFeaturesScore(request, candidate, details) {
    const requestFeatures = this.extractFeatures(request.description);
    const candidateFeatures = this.extractFeatures(candidate.description);

    const commonFeatures = requestFeatures.filter(feature => 
      candidateFeatures.some(candidateFeature => 
        this.featureSimilarity(feature, candidateFeature) > 0.7
      )
    );

    const similarity = commonFeatures.length / Math.max(requestFeatures.length, 1);
    
    details.features.match = `${commonFeatures.length} ميزة مشتركة`;
    return similarity;
  }

  extractFeatures(text) {
    if (!text) return [];
    
    const features = [];
    const featureKeywords = [
      'مسبح', 'حديقة', 'موقف سيارة', 'مصعد', 'أمن', 'حدائق', 
      'مول', 'مستشفى', 'مدرسة', 'جامعة', 'مسجد', 'كنيسة',
      'مطعم', 'فندق', 'استراحة', 'مسبح', 'حمام سباحة', 'سبا',
      'جيم', 'ملاعب', 'نادي', 'سينما', 'مكتبة', 'حديقة أطفال',
      'واي فاي', 'تكييف', 'تدفئة', 'اثاث', 'مفروش', 'جاهز',
      'جديد', 'مستعمل', 'حديث', 'قديم', 'مكتمل', 'نصف مكتمل'
    ];

    const lowerText = text.toLowerCase();
    for (const keyword of featureKeywords) {
      if (lowerText.includes(keyword)) {
        features.push(keyword);
      }
    }

    return features;
  }

  featureSimilarity(feature1, feature2) {
    if (feature1 === feature2) return 1.0;
    
    const synonyms = {
      'مسبح': ['حمام سباحة', 'swimming pool'],
      'حديقة': ['حدائق', 'park', 'garden'],
      'موقف سيارة': ['موقف سيارات', 'parking', 'car park'],
      'مصعد': ['أسانسير', 'elevator'],
      'أمن': ['حراسة', 'security', 'حراس'],
      'جيم': ['نادي رياضي', 'رياضة', 'gym'],
      'ملاعب': ['استاد', 'playground', 'ملعب'],
      'اثاث': ['مفروش', 'مكتمل', 'furnished'],
      'جاهز': ['مفروش', 'مكتمل', 'ready']
    };

    if (synonyms[feature1]?.includes(feature2)) return 0.8;
    if (synonyms[feature2]?.includes(feature1)) return 0.8;
    
    return 0.3;
  }

  async getAIAnalysis(request, candidate, score) {
    try {
      const prompt = `
قم بتحليل مطابقة عقارية بناءً على البيانات التالية:

الطلب:
- نوع العقار: ${request.property_type || 'غير محدد'}
- الموقع المفضل: ${request.preferred_locations || 'غير محدد'}
- الميزانية: ${request.budget_min || 0} - ${request.budget_max || 'غير محدد'}
- المساحة المطلوبة: ${request.preferred_area_min || 0} - ${request.preferred_area_max || 'غير محدد'}
- الوصف: ${request.description || 'غير محدد'}

الإعلان:
- نوع العقار: ${candidate.property_type || 'غير محدد'}
- الموقع: ${candidate.location || 'غير محدد'}
- السعر: ${candidate.price || 'غير محدد'}
- المساحة: ${candidate.area || 'غير محدد'}
- الوصف: ${candidate.description || 'غير محدد'}

نقاط التطابق: ${(score * 100).toFixed(1)}%

يرجى تقديم:
1. ملخص نقاط القوة في هذه المطابقة
2. نقاط الضعف أو الاختلافات
3. نصيحة للعملاء
4. مستوى الثقة في هذه المطابقة

اكتب التحليل بالعربية بشكل واضح ومفيد.
      `;

      const analysis = await aiService.generateContent(prompt);
      return {
        summary: analysis.text,
        confidence: score > 0.8 ? 'عالي' : score > 0.6 ? 'متوسط' : 'منخفض',
        recommendation: score > 0.7 ? 'ممتاز' : score > 0.6 ? 'جيد' : 'ضعيف'
      };

    } catch (error) {
      logger.error('خطأ في تحليل الذكاء الاصطناعي:', error);
      return {
        summary: 'تحليل غير متوفر',
        confidence: 'غير محدد',
        recommendation: 'غير محدد'
      };
    }
  }

  getMatchType(score) {
    if (score >= 0.9) return this.matchTypes.EXACT;
    if (score >= 0.8) return this.matchTypes.HIGH;
    if (score >= 0.7) return this.matchTypes.MEDIUM;
    if (score >= 0.6) return this.matchTypes.LOW;
    return this.matchTypes.POSSIBLE;
  }

  async createSmartMatch(matchData) {
    try {
      const query = `
        INSERT INTO matches (
          request_id, ad_id, match_type, confidence_score, status,
          ai_analysis, match_details, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        RETURNING *
      `;

      const result = await databaseService.query(query, [
        matchData.requestId,
        matchData.adId,
        matchData.matchType,
        matchData.score,
        'active',
        JSON.stringify(matchData.aiAnalysis),
        JSON.stringify(matchData.details)
      ]);

      return result.rows[0];

    } catch (error) {
      logger.error('خطأ في إنشاء المطابقة الذكية:', error);
      throw error;
    }
  }

  async sendMatchNotifications(requestId, matches) {
    try {
      const request = await this.getRequestById(requestId);
      if (!request) return;

      for (const match of matches) {
        const ad = await this.getAdById(match.ad_id);
        if (!ad) continue;

        const notification = {
          type: 'new_match',
          title: 'مطابقة عقارية جديدة',
          message: this.formatMatchMessage(request, ad, match),
          recipient_type: 'user',
          recipient_id: request.created_by,
          channel: 'in_app',
          priority: match.confidence_score > 0.8 ? 'high' : 'normal',
          data: {
            requestId: requestId,
            adId: match.ad_id,
            matchId: match.id,
            score: match.confidence_score,
            matchType: match.match_type
          }
        };

        await notificationsService.createNotification(notification);
      }

    } catch (error) {
      logger.error('خطأ في إرسال إشعارات المطابقة:', error);
    }
  }

  async getAdById(adId) {
    try {
      const query = 'SELECT * FROM ads WHERE id = $1';
      const result = await databaseService.query(query, [adId]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('خطأ في جلب بيانات الإعلان:', error);
      return null;
    }
  }

  formatMatchMessage(request, ad, match) {
    const scorePercentage = Math.round(match.confidence_score * 100);
    const matchTypeAr = {
      'exact': 'مطابقة مثالية',
      'high': 'مطابقة عالية',
      'medium': 'مطابقة متوسطة',
      'low': 'مطابقة منخفضة',
      'possible': 'مطابقة محتملة'
    };

    return `
تم العثور على مطابقة عقارية جديدة!

🏠 نوع العقار: ${ad.property_type || 'غير محدد'}
📍 الموقع: ${ad.location || 'غير محدد'}
💰 السعر: ${ad.price || 'غير محدد'} ريال
📏 المساحة: ${ad.area || 'غير محدد'} متر

🎯 نقاط التطابق: ${scorePercentage}%
📊 نوع المطابقة: ${matchTypeAr[match.match_type] || 'غير محدد'}

${match.ai_analysis?.summary || 'تحليل الذكاء الاصطناعي غير متوفر'}

يمكنك مراجعة التفاصيل في لوحة التحكم.
    `.trim();
  }

  async autoMatchAllRequests() {
    try {
      logger.info('بدء المطابقة التلقائية لجميع الطلبات');

      const query = `
        SELECT id FROM requests 
        WHERE status = 'active' 
        AND id NOT IN (
          SELECT DISTINCT request_id FROM matches 
          WHERE created_at >= CURRENT_DATE - INTERVAL '1 day'
        )
      `;

      const result = await databaseService.query(query);
      const requests = result.rows;

      let totalMatches = 0;

      for (const req of requests) {
        try {
          const matches = await this.findMatchesForRequest(req.id);
          totalMatches += matches.length;
          
          await this.delay(1000);
        } catch (error) {
          logger.error(`خطأ في معالجة الطلب ${req.id}:`, error);
        }
      }

      logger.info(`تمت المطابقة التلقائية: ${totalMatches} مطابقة جديدة`);
      return totalMatches;

    } catch (error) {
      logger.error('خطأ في المطابقة التلقائية:', error);
      throw error;
    }
  }

  async getMatchStatistics() {
    try {
      const query = `
        SELECT 
          match_type,
          COUNT(*) as count,
          AVG(confidence_score) as avg_score,
          COUNT(CASE WHEN status = 'active' THEN 1 END) as active_count
        FROM matches
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY match_type
        ORDER BY avg_score DESC
      `;

      const result = await databaseService.query(query);
      
      const stats = {
        total: 0,
        byType: {},
        averageScore: 0,
        recentMatches: result.rows
      };

      result.rows.forEach(row => {
        const count = parseInt(row.count);
        stats.total += count;
        stats.byType[row.match_type] = {
          count: count,
          avgScore: parseFloat(row.avg_score) || 0,
          activeCount: parseInt(row.active_count)
        };
        stats.averageScore += parseFloat(row.avg_score) || 0;
      });

      if (result.rows.length > 0) {
        stats.averageScore = stats.averageScore / result.rows.length;
      }

      return stats;

    } catch (error) {
      logger.error('خطأ في جلب إحصائيات المطابقة:', error);
      throw error;
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = new SmartMatchService();