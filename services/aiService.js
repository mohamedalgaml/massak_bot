const { GoogleGenerativeAI } = require('@google/generative-ai');
const logger = require('../utils/logger');
const databaseService = require('./databaseService');
const filtersService = require('./filtersService');

class AIService {
  constructor() {
    this.googleAI = null;
    this.model = null;
    this.isReady = false;
    this.cache = new Map();
  }

  async initialize() {
    try {
      const apiKey = process.env.GOOGLE_API_KEY;
      
      if (!apiKey) {
        logger.warn('مفتاح Google API غير متوفر. خدمة الذكاء الاصطناعي غير متاحة');
        return false;
      }

      this.googleAI = new GoogleGenerativeAI(apiKey);
      this.model = this.googleAI.getGenerativeModel({ 
        model: process.env.AI_MODEL || 'gemini-pro' 
      });
      
      await this.testConnection();
      
      this.isReady = true;
      logger.info('تم تهيئة خدمة الذكاء الاصطناعي بنجاح');
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة خدمة الذكاء الاصطناعي:', error);
      this.isReady = false;
      return false;
    }
  }

  async testConnection() {
    try {
      const result = await this.model.generateContent('اختبار الاتصال');
      logger.info('تم اختبار الاتصال مع Google AI بنجاح');
    } catch (error) {
      throw new Error(`فشل في اختبار الاتصال مع Google AI: ${error.message}`);
    }
  }

  async analyzeText(text, mediaUrl = null, isFromGroup = false) {
    if (!this.isReady) {
      return this.getFallbackAnalysis(text, mediaUrl, isFromGroup);
    }

    try {
      const cacheKey = this.generateCacheKey(text, mediaUrl);
      
      if (this.cache.has(cacheKey)) {
        logger.info('تم إرجاع نتيجة من التخزين المؤقت');
        return this.cache.get(cacheKey);
      }

      const prompt = this.buildAnalysisPrompt(text, mediaUrl, isFromGroup);
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const analysis = JSON.parse(response.text());

      const processedAnalysis = this.processAnalysis(analysis);
      
      this.cache.set(cacheKey, processedAnalysis);
      this.cleanupCache();
      
      return processedAnalysis;
    } catch (error) {
      logger.error('خطأ في تحليل النص بالذكاء الاصطناعي:', error);
      return this.getFallbackAnalysis(text, mediaUrl, isFromGroup);
    }
  }

  buildAnalysisPrompt(text, mediaUrl, isFromGroup) {
    const categories = [
      'عقار', 'وظائف', 'فعاليات', 'خدمات', 'أخرى'
    ];

    const propertyTypes = [
      'شقة', 'فيلا', 'أرض', 'عمارة', 'محل تجاري', 'مستودع', 'مزرعة', 'شالية', 'استراحة'
    ];

    const listingTypes = ['sale', 'rent'];

    return `
قم بتحليل النص التالي وتحديد ما إذا كان إعلان عقاري أو طلب عقاري:

النص: ${text}

${mediaUrl ? `الرابط: ${mediaUrl}` : ''}

${isFromGroup ? 'هذا النص من مجموعة واتساب' : 'هذا النص من رسالة خاصة'}

يرجى إرجاع النتيجة في شكل JSON مع التفاصيل التالية:
{
  "isAd": true/false,
  "confidence": 0.85,
  "type": "offer" أو "request",
  "category": "${categories.join('", "')}",
  "subcategory": "اختياري",
  "propertyType": "${propertyTypes.join('", "')}",
  "listingType": "${listingTypes.join('", "')}",
  "priceMin": 100000,
  "priceMax": 200000,
  "priceCurrency": "SAR",
  "areaMin": 100,
  "areaMax": 200,
  "areaUnit": "m²",
  "locationCity": "الرياض",
  "locationArea": "النخيل",
  "locationNeighborhood": "اختياري",
  "roomsMin": 2,
  "roomsMax": 4,
  "bathrooms": 2,
  "parkingSpaces": 1,
  "furnished": true/false,
  "utilitiesIncluded": true/false,
  "features": ["مسبح", "حديقة"],
  "contactName": "أحمد محمد",
  "contactPhone": "+966501234567",
  "contactWhatsapp": "+966501234567",
  "contactEmail": "email@example.com",
  "textOriginal": "النص الأصلي",
  "processedText": "النص المعالج والمطهر",
  "enhancedText": "النص المحسن بإضافة التفاصيل",
  "normalizedText": "النص المبسط للبحث",
  "details": {
    "reasoning": "سبب تصنيف هذا النص كإعلان عقاري",
    "extractedFeatures": ["الميزات المستخرجة"],
    "sentiment": "positive/neutral/negative",
    "language": "ar/en/mixed"
  }
}

تعليمات:
1. إذا لم يكن النص إعلان عقاري، ضع "isAd": false
2. تأكد من استخراج جميع المعلومات الممكنة
3. أدرج "null" للقيم غير المحددة
4. استخدم قيم منطقية للأسعار والمساحات
5. التزم بالتنسيق JSON المطلوب
`;
  }

  processAnalysis(analysis) {
    const processed = {
      isAd: analysis.isAd || false,
      confidence: analysis.confidence || 0,
      type: analysis.type || 'offer',
      category: analysis.category || 'أخرى',
      subcategory: analysis.subcategory || null,
      propertyType: analysis.propertyType || null,
      listingType: analysis.listingType || 'sale',
      priceMin: analysis.priceMin || null,
      priceMax: analysis.priceMax || null,
      priceCurrency: analysis.priceCurrency || 'SAR',
      areaMin: analysis.areaMin || null,
      areaMax: analysis.areaMax || null,
      areaUnit: analysis.areaUnit || 'm²',
      locationCity: analysis.locationCity || null,
      locationArea: analysis.locationArea || null,
      locationNeighborhood: analysis.locationNeighborhood || null,
      roomsMin: analysis.roomsMin || null,
      roomsMax: analysis.roomsMax || null,
      bathrooms: analysis.bathrooms || null,
      parkingSpaces: analysis.parkingSpaces || null,
      furnished: analysis.furnished || false,
      utilitiesIncluded: analysis.utilitiesIncluded || false,
      features: analysis.features || [],
      contactName: analysis.contactName || null,
      contactPhone: analysis.contactPhone || null,
      contactWhatsapp: analysis.contactWhatsapp || null,
      contactEmail: analysis.contactEmail || null,
      textOriginal: analysis.textOriginal || '',
      processedText: analysis.processedText || '',
      enhancedText: analysis.enhancedText || '',
      normalizedText: analysis.normalizedText || '',
      details: analysis.details || {}
    };

    return processed;
  }

  getFallbackAnalysis(text, mediaUrl, isFromGroup) {
    const words = text.toLowerCase().split(' ');
    
    const propertyKeywords = ['بيع', 'شراء', 'ايجار', 'فيلا', 'شقة', 'ارض', 'عمارة', 'محل', 'مستودع', 'مزرعة'];
    const realEstateKeywords = ['عقار', 'محلة', 'ملك', 'Property', 'sale', 'rent', 'villa', 'apartment'];
    
    const hasPropertyKeywords = propertyKeywords.some(keyword => 
      words.some(word => word.includes(keyword))
    );
    
    const hasRealEstateKeywords = realEstateKeywords.some(keyword => 
      words.some(word => word.includes(keyword))
    );

    const isAd = hasPropertyKeywords || hasRealEstateKeywords;

    let confidence = 0.3;
    if (isAd) {
      confidence = 0.7;
      if (isFromGroup) confidence += 0.1;
      if (mediaUrl) confidence += 0.1;
    }

    return {
      isAd: isAd,
      confidence: Math.min(confidence, 0.9),
      type: this.detectType(text),
      category: this.detectCategory(text),
      subcategory: null,
      propertyType: this.detectPropertyType(text),
      listingType: this.detectListingType(text),
      priceMin: this.extractPrice(text, 'min'),
      priceMax: this.extractPrice(text, 'max'),
      priceCurrency: 'SAR',
      areaMin: this.extractArea(text, 'min'),
      areaMax: this.extractArea(text, 'max'),
      areaUnit: 'm²',
      locationCity: this.extractLocation(text),
      locationArea: null,
      locationNeighborhood: null,
      roomsMin: this.extractRooms(text, 'min'),
      roomsMax: this.extractRooms(text, 'max'),
      bathrooms: null,
      parkingSpaces: null,
      furnished: text.includes('مفروش') || text.includes('furnished'),
      utilitiesIncluded: text.includes('مسبح') || text.includes('صالة رياضية'),
      features: this.extractFeatures(text),
      contactName: null,
      contactPhone: this.extractPhone(text),
      contactWhatsapp: this.extractWhatsApp(text),
      contactEmail: this.extractEmail(text),
      textOriginal: text,
      processedText: this.cleanText(text),
      enhancedText: text,
      normalizedText: this.normalizeText(text),
      details: {
        reasoning: 'تحليل أساسي بناءً على الكلمات المفتاحية',
        extractedFeatures: this.extractFeatures(text),
        sentiment: 'neutral',
        language: this.detectLanguage(text)
      }
    };
  }

  detectType(text) {
    const requestKeywords = ['بحث', 'ابحث', 'محتاج', 'طلب', 'looking', 'need', 'طلب'];
    const offerKeywords = ['بيع', 'ايجار', 'عرض', 'sale', 'rent', 'offer', 'avail'];
    
    const hasRequest = requestKeywords.some(keyword => text.includes(keyword));
    const hasOffer = offerKeywords.some(keyword => text.includes(keyword));
    
    if (hasRequest && !hasOffer) return 'request';
    if (hasOffer && !hasRequest) return 'offer';
    
    return 'offer';
  }

  detectCategory(text) {
    if (text.includes('وظيفة') || text.includes('job') || text.includes('hire')) return 'وظائف';
    if (text.includes('فعالية') || text.includes('event') || text.includes('conference')) return 'فعاليات';
    if (text.includes('خدمة') || text.includes('service') || text.includes('صيانة')) return 'خدمات';
    return 'عقار';
  }

  detectPropertyType(text) {
    if (text.includes('فيلا') || text.includes('villa')) return 'فيلا';
    if (text.includes('شقة') || text.includes('apartment')) return 'شقة';
    if (text.includes('ارض') || text.includes('land')) return 'أرض';
    if (text.includes('عمارة') || text.includes('building')) return 'عمارة';
    if (text.includes('محل') || text.includes('shop')) return 'محل تجاري';
    if (text.includes('مستودع') || text.includes('warehouse')) return 'مستودع';
    if (text.includes('مزرعة') || text.includes('farm')) return 'مزرعة';
    return 'أخرى';
  }

  detectListingType(text) {
    if (text.includes('ايجار') || text.includes('rent')) return 'rent';
    return 'sale';
  }

  extractPrice(text, type) {
    const priceRegex = /(\d{1,3}(?:,\d{3})*|\d+)(?:\s*(?:ريال|SAR|RM|درهم))?/gi;
    const prices = [];
    let match;

    while ((match = priceRegex.exec(text)) !== null) {
      const price = parseInt(match[1].replace(/,/g, ''));
      if (price > 0) {
        prices.push(price);
      }
    }

    if (prices.length === 0) return null;
    
    if (type === 'min') {
      return Math.min(...prices);
    } else if (type === 'max') {
      return Math.max(...prices);
    }
    
    return prices[0];
  }

  extractArea(text, type) {
    const areaRegex = /(\d+)\s*(?:متر|متر مربع|m²|sqm)/gi;
    const areas = [];
    let match;

    while ((match = areaRegex.exec(text)) !== null) {
      const area = parseInt(match[1]);
      if (area > 0) {
        areas.push(area);
      }
    }

    if (areas.length === 0) return null;
    
    if (type === 'min') {
      return Math.min(...areas);
    } else if (type === 'max') {
      return Math.max(...areas);
    }
    
    return areas[0];
  }

  extractLocation(text) {
    const saudiCities = [
      'الرياض', 'جدة', 'مكة المكرمة', 'المدينة المنورة', 'الدمام', 'الخبر', 'الظهران',
      'بريدة', 'تبوك', 'خميس مشيط', 'حائل', 'جازان', 'نجران', 'الباحة', 'القصيم',
      'Riyadh', 'Jeddah', 'Makkah', 'Madinah', 'Dammam', 'Khobar', 'Taif', 'Hail'
    ];

    for (const city of saudiCities) {
      if (text.includes(city)) {
        return city;
      }
    }

    return null;
  }

  extractRooms(text, type) {
    const roomRegex = /(\d+)\s*(?:غرفة|غرف|room|rooms|صالة|salon)/gi;
    const rooms = [];
    let match;

    while ((match = roomRegex.exec(text)) !== null) {
      const roomCount = parseInt(match[1]);
      if (roomCount > 0 && roomCount <= 20) {
        rooms.push(roomCount);
      }
    }

    if (rooms.length === 0) return null;
    
    if (type === 'min') {
      return Math.min(...rooms);
    } else if (type === 'max') {
      return Math.max(...rooms);
    }
    
    return rooms[0];
  }

  extractFeatures(text) {
    const features = [];
    
    const featureKeywords = {
      'مسبح': 'مسبح',
      'حديقة': 'حديقة',
      'صالة رياضية': 'صالة رياضية',
      'موقف سيارات': 'موقف سيارات',
      'مكيف': 'مكيف',
      'بلكونة': 'بلكونة',
      'مفروش': 'مفروش',
      'مصعد': 'مصعد',
      'بواب': 'بواب',
      'نظام أمان': 'نظام أمان',
      'نادي صحي': 'نادي صحي',
      'ملعب أطفال': 'ملعب أطفال'
    };

    for (const [keyword, feature] of Object.entries(featureKeywords)) {
      if (text.includes(keyword)) {
        features.push(feature);
      }
    }

    return features;
  }

  extractPhone(text) {
    const phoneRegex = /(\+?966|0)?[5-9]\d{8}/g;
    const match = text.match(phoneRegex);
    return match ? match[0] : null;
  }

  extractWhatsApp(text) {
    const waRegex = /(\+?966|0)?[5-9]\d{8}/g;
    const match = text.match(waRegex);
    return match ? match[0] : null;
  }

  extractEmail(text) {
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    const match = text.match(emailRegex);
    return match ? match[0] : null;
  }

  cleanText(text) {
    return text
      .replace(/\s+/g, ' ')
      .trim();
  }

  normalizeText(text) {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  detectLanguage(text) {
    const arabicRegex = /[ء-ي]/;
    const englishRegex = /[a-zA-Z]/;
    
    const arabicCount = (text.match(arabicRegex) || []).length;
    const englishCount = (text.match(englishRegex) || []).length;
    
    if (arabicCount > englishCount) return 'ar';
    if (englishCount > arabicCount) return 'en';
    return 'mixed';
  }

  generateCacheKey(text, mediaUrl) {
    const textHash = this.simpleHash(text);
    const mediaHash = mediaUrl ? this.simpleHash(mediaUrl) : '0';
    return `${textHash}_${mediaHash}`;
  }

  simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }

  cleanupCache() {
    if (this.cache.size > 1000) {
      const keys = Array.from(this.cache.keys());
      const toDelete = keys.slice(0, 500);
      
      toDelete.forEach(key => {
        this.cache.delete(key);
      });
    }
  }

  async enhanceText(text, category, propertyType) {
    if (!this.isReady) {
      return text;
    }

    try {
      const prompt = `
قم بتحسين النص التالي للإعلان العقاري:

النص الأصلي: ${text}

الفئة: ${category}
نوع العقار: ${propertyType}

المطلوب:
1. تحسين الكتابة والتدقيق اللغوي
2. إضافة تفاصيل مفيدة
3. تنسيق المعلومات بشكل واضح
4. إبقاء المعنى الأصلي

إرجاع النص المحسن فقط دون أي تعليق إضافي.
`;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return response.text().trim();
    } catch (error) {
      logger.error('خطأ في تحسين النص:', error);
      return text;
    }
  }

  async generateDescription(ads) {
    if (!this.isReady || !ads || ads.length === 0) {
      return 'لا توجد إعلانات متاحة';
    }

    try {
      const adsText = ads.slice(0, 5).map(ad => 
        `إعلان ${ad.category}: ${ad.text_original?.substring(0, 200)}...`
      ).join('\n\n');

      const prompt = `
اكتب وصفاً موجزاً للإعلانات العقارية التالية:

${adsText}

اكتب ملخصاً مفيداً يتضمن:
1. عدد الإعلانات المتاحة
2. الفئات الرئيسية
3. المواقع الشائعة
4. نصائح للباحثين

المطلوب 3-4 جمل فقط.
`;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return response.text().trim();
    } catch (error) {
      logger.error('خطأ في توليد الوصف:', error);
      return 'إعلانات عقارية متنوعة متاحة للبحث والاختيار';
    }
  }

  async suggestMatches(ad, requests) {
    if (!this.isReady) {
      return this.getBasicMatches(ad, requests);
    }

    try {
      const requestText = requests.slice(0, 10).map(req => 
        `طلب ${req.category}: ${req.description?.substring(0, 100)}...`
      ).join('\n');

      const prompt = `
هذه بيانات إعلان عقاري:

الإعلان: ${JSON.stringify(ad)}

هذه طلبات العقاريين:

${requestText}

حدد أفضل 3 طلبات تطابق هذا الإعلان. 
أرجع النتيجة في شكل JSON:
[
  {
    "requestId": "id",
    "matchScore": 0.85,
    "reasons": ["سبب التطابق 1", "سبب التطابق 2"]
  }
]
`;

      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      return JSON.parse(response.text());
    } catch (error) {
      logger.error('خطأ في اقتراح المطابقات:', error);
      return this.getBasicMatches(ad, requests);
    }
  }

  getBasicMatches(ad, requests) {
    const matches = [];
    
    for (const request of requests.slice(0, 10)) {
      let score = 0;
      const reasons = [];
      
      if (ad.category === request.category) {
        score += 0.3;
        reasons.push('نفس الفئة');
      }
      
      if (ad.property_type === request.property_type) {
        score += 0.2;
        reasons.push('نفس نوع العقار');
      }
      
      if (ad.location_city && request.preferred_locations?.includes(ad.location_city)) {
        score += 0.3;
        reasons.push('الموقع المناسب');
      }
      
      if (ad.price_min && request.budget_min && ad.price_min <= request.budget_max) {
        score += 0.2;
        reasons.push('السعر مناسب');
      }
      
      matches.push({
        requestId: request.id,
        matchScore: score,
        reasons: reasons
      });
    }
    
    return matches
      .filter(match => match.matchScore > 0.3)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 3);
  }

  isReady() {
    return this.isReady;
  }
}

module.exports = new AIService();