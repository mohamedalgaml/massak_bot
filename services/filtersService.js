const logger = require('../utils/logger');
const databaseService = require('./databaseService');

class FiltersService {
  constructor() {
    this.activeFilters = new Map();
    this.isLoaded = false;
  }

  async initialize() {
    try {
      await this.loadFilters();
      this.isLoaded = true;
      logger.info('تم تهيئة خدمة المرشحات بنجاح');
      return true;
    } catch (error) {
      logger.error('فشل في تهيئة خدمة المرشحات:', error);
      return false;
    }
  }

  async loadFilters() {
    try {
      const query = `
        SELECT * FROM word_filters 
        WHERE is_active = true 
        ORDER BY created_at DESC
      `;
      
      const result = await databaseService.query(query);
      
      for (const filter of result.rows) {
        this.activeFilters.set(filter.id, filter);
      }
      
      logger.info(`تم تحميل ${this.activeFilters.size} مرشح نشط`);
    } catch (error) {
      logger.error('خطأ في تحميل المرشحات:', error);
      throw error;
    }
  }

  async addFilter(name, filterType, words, category = null, propertyType = null, confidenceThreshold = 0.5, createdBy = null) {
    try {
      const filterData = {
        name,
        filter_type: filterType,
        words: words,
        category: category,
        property_type: propertyType,
        confidence_threshold: confidenceThreshold,
        created_by: createdBy,
        is_active: true
      };

      const query = `
        INSERT INTO word_filters (name, filter_type, words, category, property_type, confidence_threshold, created_by, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `;

      const result = await databaseService.query(query, [
        filterData.name,
        filterData.filter_type,
        JSON.stringify(filterData.words),
        filterData.category,
        filterData.property_type,
        filterData.confidence_threshold,
        filterData.created_by,
        filterData.is_active
      ]);

      const filter = result.rows[0];
      this.activeFilters.set(filter.id, filter);
      
      logger.info(`تم إضافة مرشح جديد: ${name}`);
      return filter;
    } catch (error) {
      logger.error('خطأ في إضافة المرشح:', error);
      throw error;
    }
  }

  async updateFilter(filterId, updateData) {
    try {
      const fields = [];
      const values = [];
      let paramIndex = 1;

      Object.keys(updateData).forEach(key => {
        if (updateData[key] !== undefined) {
          fields.push(`${key} = $${paramIndex}`);
          values.push(key === 'words' ? JSON.stringify(updateData[key]) : updateData[key]);
          paramIndex++;
        }
      });

      if (fields.length === 0) {
        throw new Error('لا توجد حقول للتحديث');
      }

      const query = `
        UPDATE word_filters 
        SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $${paramIndex}
        RETURNING *
      `;

      values.push(filterId);
      const result = await databaseService.query(query, values);
      
      if (result.rows.length === 0) {
        throw new Error('المرشح غير موجود');
      }

      const filter = result.rows[0];
      this.activeFilters.set(filter.id, filter);
      
      logger.info(`تم تحديث المرشح: ${filter.name}`);
      return filter;
    } catch (error) {
      logger.error('خطأ في تحديث المرشح:', error);
      throw error;
    }
  }

  async deleteFilter(filterId) {
    try {
      const query = 'DELETE FROM word_filters WHERE id = $1';
      const result = await databaseService.query(query, [filterId]);
      
      if (result.rowCount === 0) {
        throw new Error('المرشح غير موجود');
      }

      this.activeFilters.delete(filterId);
      logger.info(`تم حذف المرشح: ${filterId}`);
      return true;
    } catch (error) {
      logger.error('خطأ في حذف المرشح:', error);
      throw error;
    }
  }

  async toggleFilterStatus(filterId, isActive) {
    try {
      return await this.updateFilter(filterId, { is_active: isActive });
    } catch (error) {
      logger.error('خطأ في تغيير حالة المرشح:', error);
      throw error;
    }
  }

  getFilters(filters = {}) {
    const { filter_type, category, property_type, is_active } = filters;
    
    let filtersArray = Array.from(this.activeFilters.values());
    
    if (filter_type) {
      filtersArray = filtersArray.filter(f => f.filter_type === filter_type);
    }
    
    if (category) {
      filtersArray = filtersArray.filter(f => f.category === category);
    }
    
    if (property_type) {
      filtersArray = filtersArray.filter(f => f.property_type === property_type);
    }
    
    if (is_active !== undefined) {
      filtersArray = filtersArray.filter(f => f.is_active === is_active);
    }
    
    return filtersArray;
  }

  getFilterById(filterId) {
    return this.activeFilters.get(filterId);
  }

  async applyFilters(text, category, propertyType, confidence) {
    const result = {
      isAllowed: true,
      reason: '',
      filteredWords: [],
      appliedFilters: []
    };

    try {
      const relevantFilters = this.getFilters({
        filter_type: 'exclusion',
        category: category,
        property_type: propertyType
      });

      for (const filter of relevantFilters) {
        const words = Array.isArray(filter.words) ? filter.words : JSON.parse(filter.words || '[]');
        
        for (const word of words) {
          if (text.toLowerCase().includes(word.toLowerCase())) {
            result.isAllowed = false;
            result.filteredWords.push(word);
            result.appliedFilters.push({
              filterId: filter.id,
              filterName: filter.name,
              word: word,
              confidence: filter.confidence_threshold
            });
            
            result.reason = `النص يحتوي على كلمات مرفوضة: ${result.filteredWords.join(', ')}`;
            
            if (confidence < filter.confidence_threshold) {
              result.reason += ` (الثقة منخفضة: ${confidence})`;
            }
            
            return result;
          }
        }
      }

      const inclusionFilters = this.getFilters({
        filter_type: 'inclusion',
        category: category
      });

      for (const filter of inclusionFilters) {
        const words = Array.isArray(filter.words) ? filter.words : JSON.parse(filter.words || '[]');
        
        for (const word of words) {
          if (text.toLowerCase().includes(word.toLowerCase())) {
            result.appliedFilters.push({
              filterId: filter.id,
              filterName: filter.name,
              word: word,
              confidence: filter.confidence_threshold
            });
          }
        }
      }

      return result;
    } catch (error) {
      logger.error('خطأ في تطبيق المرشحات:', error);
      return {
        isAllowed: true,
        reason: 'خطأ في تطبيق المرشحات',
        filteredWords: [],
        appliedFilters: []
      };
    }
  }

  async filterAd(adData) {
    const {
      text_original,
      category,
      property_type,
      ai_confidence
    } = adData;

    const filterResult = await this.applyFilters(
      text_original,
      category,
      property_type,
      ai_confidence
    );

    if (!filterResult.isAllowed) {
      return {
        isAllowed: false,
        moderationStatus: 'rejected',
        moderationNotes: filterResult.reason,
        appliedFilters: filterResult.appliedFilters
      };
    }

    if (filterResult.appliedFilters.length > 0) {
      return {
        isAllowed: true,
        moderationStatus: 'pending',
        moderationNotes: `تم تطبيق ${filterResult.appliedFilters.length} مرشحات`,
        appliedFilters: filterResult.appliedFilters
      };
    }

    return {
      isAllowed: true,
      moderationStatus: 'approved',
      moderationNotes: 'مرر عبر جميع المرشحات',
      appliedFilters: []
    };
  }

  async createDefaultFilters() {
    try {
      const defaultFilters = [
        {
          name: 'كلمات السبام',
          filter_type: 'exclusion',
          words: ['spam', 'بدون', 'مجاني', 'مبالغ', 'احتيال', 'مزيفة', 'lucky', 'winner', 'جائزة'],
          category: null,
          property_type: null,
          confidence_threshold: 0.5
        },
        {
          name: 'مرشحات الوظائف',
          filter_type: 'exclusion',
          words: ['وظيفة', 'توظيف', 'job', 'hire', 'employment', 'كاريير', 'salary'],
          category: 'وظائف',
          property_type: null,
          confidence_threshold: 0.6
        },
        {
          name: 'مرشحات الفعاليات',
          filter_type: 'exclusion',
          words: ['فعالية', 'حفل', 'مؤتمر', 'event', 'conference', 'seminar', 'workshop'],
          category: 'فعاليات',
          property_type: null,
          confidence_threshold: 0.6
        },
        {
          name: 'مرشحات الخدمات',
          filter_type: 'inclusion',
          words: ['خدمة', 'صيانة', 'تنظيف', 'فني', 'تصليح', 'service', 'maintenance'],
          category: 'خدمات',
          property_type: null,
          confidence_threshold: 0.4
        },
        {
          name: 'مرشحات الصور المزيفة',
          filter_type: 'exclusion',
          words: ['مزيفة', 'fake', 'مصطنعة', ' morphed'],
          category: null,
          property_type: null,
          confidence_threshold: 0.7
        },
        {
          name: 'مرشحات الأسعار غير المنطقية',
          filter_type: 'exclusion',
          words: ['جنيه', 'دولار', 'مليون'],
          category: null,
          property_type: null,
          confidence_threshold: 0.8
        }
      ];

      for (const filterData of defaultFilters) {
        try {
          await this.addFilter(
            filterData.name,
            filterData.filter_type,
            filterData.words,
            filterData.category,
            filterData.property_type,
            filterData.confidence_threshold
          );
        } catch (error) {
          logger.warn(`تعذر إنشاء المرشح ${filterData.name}:`, error.message);
        }
      }

      logger.info('تم إنشاء المرشحات الافتراضية');
    } catch (error) {
      logger.error('خطأ في إنشاء المرشحات الافتراضية:', error);
    }
  }

  async getFilterStatistics() {
    try {
      const filters = Array.from(this.activeFilters.values());
      
      const stats = {
        total: filters.length,
        active: filters.filter(f => f.is_active).length,
        inactive: filters.filter(f => !f.is_active).length,
        exclusion: filters.filter(f => f.filter_type === 'exclusion').length,
        inclusion: filters.filter(f => f.filter_type === 'inclusion').length,
        byCategory: {},
        byPropertyType: {},
        totalWords: 0
      };

      for (const filter of filters) {
        const words = Array.isArray(filter.words) ? filter.words : JSON.parse(filter.words || '[]');
        stats.totalWords += words.length;
        
        if (filter.category) {
          stats.byCategory[filter.category] = (stats.byCategory[filter.category] || 0) + 1;
        }
        
        if (filter.property_type) {
          stats.byPropertyType[filter.property_type] = (stats.byPropertyType[filter.property_type] || 0) + 1;
        }
      }

      return stats;
    } catch (error) {
      logger.error('خطأ في حساب إحصائيات المرشحات:', error);
      return {
        total: 0,
        active: 0,
        inactive: 0,
        exclusion: 0,
        inclusion: 0,
        byCategory: {},
        byPropertyType: {},
        totalWords: 0
      };
    }
  }

  async testFilter(text, category = null, propertyType = null) {
    const result = await this.applyFilters(text, category, propertyType, 0.8);
    
    return {
      originalText: text,
      category: category,
      propertyType: propertyType,
      result: result,
      recommendations: this.generateRecommendations(result, text)
    };
  }

  generateRecommendations(filterResult, text) {
    const recommendations = [];
    
    if (!filterResult.isAllowed) {
      recommendations.push({
        type: 'warning',
        message: 'النص يحتوي على كلمات مرفوضة. يرجى مراجعة المحتوى.'
      });
      
      recommendations.push({
        type: 'suggestion',
        message: 'استبدل الكلمات المرفوضة ببدائل مناسبة'
      });
    }
    
    if (text.length < 50) {
      recommendations.push({
        type: 'suggestion',
        message: 'النص قصير جداً. إضافة المزيد من التفاصيل قد يزيد من جودة الإعلان'
      });
    }
    
    if (text.length > 1000) {
      recommendations.push({
        type: 'suggestion',
        message: 'النص طويل جداً. فكر في تلخيص النقاط الرئيسية'
      });
    }
    
    const uppercaseRatio = (text.match(/[A-Z]/g) || []).length / text.length;
    if (uppercaseRatio > 0.3) {
      recommendations.push({
        type: 'warning',
        message: 'النص يحتوي على نسبة عالية من الأحرف الكبيرة. هذا قد يؤثر على قابلية القراءة'
      });
    }
    
    return recommendations;
  }

  async exportFilters() {
    try {
      const filters = Array.from(this.activeFilters.values());
      
      const exportData = filters.map(filter => ({
        name: filter.name,
        filter_type: filter.filter_type,
        words: Array.isArray(filter.words) ? filter.words : JSON.parse(filter.words || '[]'),
        category: filter.category,
        property_type: filter.property_type,
        confidence_threshold: filter.confidence_threshold,
        is_active: filter.is_active
      }));
      
      return {
        exportedAt: new Date().toISOString(),
        totalFilters: filters.length,
        filters: exportData
      };
    } catch (error) {
      logger.error('خطأ في تصدير المرشحات:', error);
      throw error;
    }
  }

  async importFilters(importData) {
    try {
      const results = {
        imported: 0,
        skipped: 0,
        errors: []
      };

      for (const filterData of importData.filters) {
        try {
          await this.addFilter(
            filterData.name,
            filterData.filter_type,
            filterData.words,
            filterData.category,
            filterData.property_type,
            filterData.confidence_threshold
          );
          results.imported++;
        } catch (error) {
          results.skipped++;
          results.errors.push({
            filterName: filterData.name,
            error: error.message
          });
        }
      }

      logger.info(`تم استيراد ${results.imported} مرشح، تخطي ${results.skipped} مرشح`);
      return results;
    } catch (error) {
      logger.error('خطأ في استيراد المرشحات:', error);
      throw error;
    }
  }

  isLoaded() {
    return this.isLoaded;
  }
}

module.exports = new FiltersService();