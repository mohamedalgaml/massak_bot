/**
 * Middleware للتحقق من المصادقة والصلاحيات
 * Authentication and Permission Middleware
 * 
 * @author MiniMax Agent
 * @version 1.0.0
 */

const jwt = require('jsonwebtoken');
const permissionService = require('../services/permissionService');
const databaseService = require('../services/databaseService');
const logger = require('../utils/logger');

class AuthMiddleware {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'fallback-secret';
  }

  /**
   * التحقق من رمز الوصول
   * @param {boolean} strict - هل يتطلب تسجيل دخول صارم
   * @returns {function} - middleware function
   */
  authenticateJWT(strict = true) {
    return async (req, res, next) => {
      try {
        const authHeader = req.headers.authorization;
        
        if (!authHeader) {
          if (strict) {
            return res.status(401).json({
              success: false,
              error: 'غير مصرح - رمز الوصول مطلوب'
            });
          } else {
            req.user = null;
            return next();
          }
        }

        const token = authHeader.split(' ')[1]; // Bearer TOKEN
        if (!token) {
          if (strict) {
            return res.status(401).json({
              success: false,
              error: 'غير مصرح - صيغة رمز غير صحيحة'
            });
          } else {
            req.user = null;
            return next();
          }
        }

        // التحقق من الرمز
        const payload = jwt.verify(token, this.jwtSecret);
        if (payload.type !== 'access') {
          return res.status(401).json({
            success: false,
            error: 'رمز غير صالح'
          });
        }

        // التحقق من وجود الجلسة
        const client = await databaseService.getClient();
        const sessionResult = await client.query(
          'SELECT * FROM user_sessions WHERE session_token = $1 AND is_active = true AND expires_at > NOW()',
          [token]
        );

        if (sessionResult.rows.length === 0) {
          return res.status(401).json({
            success: false,
            error: 'الجلسة منتهية الصلاحية'
          });
        }

        // جلب بيانات المستخدم
        const userResult = await client.query(
          'SELECT * FROM users WHERE id = $1 AND is_active = true',
          [payload.sub]
        );

        if (userResult.rows.length === 0) {
          return res.status(401).json({
            success: false,
            error: 'المستخدم غير موجود'
          });
        }

        const user = userResult.rows[0];

        // إضافة بيانات المستخدم للـ request
        req.user = {
          id: user.id,
          username: user.username,
          email: user.email,
          full_name: user.full_name,
          role: user.role
        };

        // تحديث آخر نشاط
        await client.query(
          'UPDATE user_sessions SET last_activity = NOW() WHERE session_token = $1',
          [token]
        );

        next();

      } catch (error) {
        if (error.name === 'JsonWebTokenError') {
          return res.status(401).json({
            success: false,
            error: 'رمز غير صالح'
          });
        } else if (error.name === 'TokenExpiredError') {
          return res.status(401).json({
            success: false,
            error: 'الرمز منتهي الصلاحية'
          });
        } else {
          logger.error('خطأ في المصادقة:', error);
          res.status(500).json({
            success: false,
            error: 'خطأ في الخادم'
          });
        }
      }
    };
  }

  /**
   * التحقق من الصلاحية
   * @param {string} permission - اسم الصلاحية
   * @param {object} options - خيارات إضافية
   * @returns {function} - middleware function
   */
  requirePermission(permission, options = {}) {
    return async (req, res, next) => {
      try {
        if (!req.user) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        const hasPermission = await permissionService.hasPermission(req.user.id, permission, {
          route: req.path,
          method: req.method,
          userAgent: req.get('User-Agent'),
          ipAddress: req.ip,
          resourceId: req.params.id,
          ...options.context
        });

        if (!hasPermission) {
          return res.status(403).json({
            success: false,
            error: 'غير مصرح - الصلاحية غير متوفرة'
          });
        }

        next();

      } catch (error) {
        logger.error('خطأ في middleware الصلاحية:', error);
        res.status(500).json({
          success: false,
          error: 'خطأ في الخادم'
        });
      }
    };
  }

  /**
   * التحقق من الدور
   * @param {string|array} roles - الأدوار المطلوبة
   * @returns {function} - middleware function
   */
  requireRole(roles) {
    return async (req, res, next) => {
      try {
        if (!req.user) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        const userRoles = await permissionService.getUserRoles(req.user.id);
        const userRoleNames = userRoles.map(role => role.name);

        const requiredRoles = Array.isArray(roles) ? roles : [roles];
        const hasRequiredRole = requiredRoles.some(role => userRoleNames.includes(role));

        if (!hasRequiredRole) {
          return res.status(403).json({
            success: false,
            error: 'غير مصرح - الدور المطلوب غير متوفر'
          });
        }

        next();

      } catch (error) {
        logger.error('خطأ في middleware الدور:', error);
        res.status(500).json({
          success: false,
          error: 'خطأ في الخادم'
        });
      }
    };
  }

  /**
   * التحقق من عدة صلاحيات
   * @param {array} permissions - قائمة الصلاحيات
   * @param {string} mode - ALL أو ANY
   * @returns {function} - middleware function
   */
  requirePermissions(permissions, mode = 'ALL') {
    return async (req, res, next) => {
      try {
        if (!req.user) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        let hasRequiredPermissions;
        const context = {
          route: req.path,
          method: req.method,
          userAgent: req.get('User-Agent'),
          ipAddress: req.ip,
          resourceId: req.params.id
        };

        if (mode === 'ALL') {
          hasRequiredPermissions = await permissionService.hasAllPermissions(req.user.id, permissions, context);
        } else {
          hasRequiredPermissions = await permissionService.hasAnyPermission(req.user.id, permissions, context);
        }

        if (!hasRequiredPermissions) {
          return res.status(403).json({
            success: false,
            error: `غير مصرح - الصلاحيات المطلوبة (${mode}) غير متوفرة`
          });
        }

        next();

      } catch (error) {
        logger.error('خطأ في middleware الصلاحيات:', error);
        res.status(500).json({
          success: false,
          error: 'خطأ في الخادم'
        });
      }
    };
  }

  /**
   * التحقق من ملكية المورد
   * @param {string} paramName - اسم المعامل
   * @param {string} userIdField - حقل معرف المستخدم
   * @returns {function} - middleware function
   */
  requireOwnership(paramName = 'id', userIdField = 'user_id') {
    return async (req, res, next) => {
      try {
        if (!req.user) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        // الحصول على الدور الحالي
        const userRoles = await permissionService.getUserRoles(req.user.id);
        const isAdmin = userRoles.some(role => role.name === 'admin' || role.name === 'super_admin');

        // إذا كان مدير، يسمح بالوصول
        if (isAdmin) {
          return next();
        }

        const resourceId = req.params[paramName];
        if (!resourceId) {
          return res.status(400).json({
            success: false,
            error: 'معرف المورد مطلوب'
          });
        }

        // التحقق من الملكية (يجب تطبيق هذا حسب نوع المورد)
        // هذا مثال عام - يمكن تخصيصه حسب الحاجة
        const client = await databaseService.getClient();
        const tableName = this.getTableNameFromRoute(req.path);
        
        if (tableName) {
          const result = await client.query(
            `SELECT ${userIdField} FROM ${tableName} WHERE id = $1`,
            [resourceId]
          );

          if (result.rows.length === 0) {
            return res.status(404).json({
              success: false,
              error: 'المورد غير موجود'
            });
          }

          const resource = result.rows[0];
          if (resource[userIdField] !== req.user.id) {
            return res.status(403).json({
              success: false,
              error: 'غير مصرح - لا تملك هذا المورد'
            });
          }
        }

        next();

      } catch (error) {
        logger.error('خطأ في middleware الملكية:', error);
        res.status(500).json({
          success: false,
          error: 'خطأ في الخادم'
        });
      }
    };
  }

  /**
   * تسجيل النشاط
   * @param {string} action - الإجراء
   * @param {string} resource - المورد
   * @returns {function} - middleware function
   */
  logActivity(action, resource) {
    return async (req, res, next) => {
      try {
        // إضافة معلومات النشاط للـ request
        req.activityInfo = {
          action,
          resource,
          userId: req.user?.id,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        };

        next();
      } catch (error) {
        logger.error('خطأ في middleware تسجيل النشاط:', error);
        next(); // لا نريد أن نتوقف بسبب خطأ في التسجيل
      }
    };
  }

  /**
   * التحقق من معدل الطلبات
   * @param {object} options - خيارات المعدل
   * @returns {function} - middleware function
   */
  rateLimit(options = {}) {
    const defaultOptions = {
      windowMs: 15 * 60 * 1000, // 15 دقيقة
      max: 100, // 100 طلب لكل نافذة زمنية
      message: 'تم تجاوز الحد المسموح من الطلبات',
      ...options
    };

    const attempts = new Map();

    return (req, res, next) => {
      const key = req.ip + (req.user ? req.user.id : '');
      const now = Date.now();
      
      // تنظيف المحاولات القديمة
      for (const [key, attempts] of attempts.entries()) {
        if (now - attempts.firstAttempt > defaultOptions.windowMs) {
          attempts.delete(key);
        }
      }

      if (!attempts.has(key)) {
        attempts.set(key, {
          firstAttempt: now,
          count: 1
        });
        return next();
      }

      const userAttempts = attempts.get(key);
      
      if (now - userAttempts.firstAttempt > defaultOptions.windowMs) {
        // إعادة تعيين النافذة الزمنية
        userAttempts.firstAttempt = now;
        userAttempts.count = 1;
        return next();
      }

      if (userAttempts.count >= defaultOptions.max) {
        return res.status(429).json({
          success: false,
          error: defaultOptions.message,
          retryAfter: Math.ceil((userAttempts.firstAttempt + defaultOptions.windowMs - now) / 1000)
        });
      }

      userAttempts.count++;
      next();
    };
  }

  /**
   * التحقق من صحة البيانات
   * @param {object} schema - مخطط التحقق
   * @returns {function} - middleware function
   */
  validate(schema) {
    return (req, res, next) => {
      const { error, value } = schema.validate(req.body, {
        abortEarly: false,
        allowUnknown: true,
        stripUnknown: true
      });

      if (error) {
        const errorDetails = error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }));

        return res.status(400).json({
          success: false,
          error: 'بيانات غير صحيحة',
          details: errorDetails
        });
      }

      req.body = value;
      next();
    };
  }

  /**
   * استخراج اسم الجدول من المسار
   * @param {string} route - مسار الطلب
   * @returns {string} - اسم الجدول
   */
  getTableNameFromRoute(route) {
    const routeMap = {
      '/api/ads': 'ads',
      '/api/requests': 'requests',
      '/api/matches': 'matches',
      '/api/users': 'users',
      // يمكن إضافة المزيد حسب الحاجة
    };

    return routeMap[route] || null;
  }

  /**
   * إنشاء API Key للمطورين
   * @param {string} userId - معرف المستخدم
   * @param {string} name - اسم المفتاح
   * @param {array} permissions - الصلاحيات
   * @param {Date} expiresAt - تاريخ انتهاء الصلاحية
   * @returns {object} - تفاصيل المفتاح
   */
  async createApiKey(userId, name, permissions = [], expiresAt = null) {
    try {
      const apiKey = 'rk_' + require('crypto').randomBytes(32).toString('hex');
      const hashedKey = require('crypto')
        .createHash('sha256')
        .update(apiKey)
        .digest('hex');

      const client = await databaseService.getClient();
      
      await client.query(
        'INSERT INTO api_keys (user_id, name, key_hash, permissions, expires_at) VALUES ($1, $2, $3, $4, $5)',
        [userId, name, hashedKey, permissions, expiresAt]
      );

      logger.info('تم إنشاء API Key جديد', { userId, name, permissions });

      return {
        apiKey,
        name,
        permissions,
        expiresAt
      };

    } catch (error) {
      logger.error('خطأ في إنشاء API Key:', error);
      throw error;
    }
  }

  /**
   * التحقق من API Key
   * @returns {function} - middleware function
   */
  authenticateApiKey() {
    return async (req, res, next) => {
      try {
        const apiKey = req.headers['x-api-key'];
        
        if (!apiKey) {
          return res.status(401).json({
            success: false,
            error: 'API Key مطلوب'
          });
        }

        const hashedKey = require('crypto')
          .createHash('sha256')
          .update(apiKey)
          .digest('hex');

        const client = await databaseService.getClient();
        const result = await client.query(
          'SELECT ak.*, u.is_active FROM api_keys ak JOIN users u ON ak.user_id = u.id WHERE ak.key_hash = $1 AND ak.is_active = true AND (ak.expires_at IS NULL OR ak.expires_at > NOW()) AND u.is_active = true',
          [hashedKey]
        );

        if (result.rows.length === 0) {
          return res.status(401).json({
            success: false,
            error: 'API Key غير صالح'
          });
        }

        const apiKeyData = result.rows[0];
        
        // التحقق من الصلاحيات
        if (apiKeyData.permissions && apiKeyData.permissions.length > 0) {
          const hasPermission = await permissionService.hasAnyPermission(
            apiKeyData.user_id,
            apiKeyData.permissions
          );

          if (!hasPermission) {
            return res.status(403).json({
              success: false,
              error: 'الصلاحيات غير كافية'
            });
          }
        }

        req.apiKey = apiKeyData;
        req.user = { id: apiKeyData.user_id };

        next();

      } catch (error) {
        logger.error('خطأ في التحقق من API Key:', error);
        res.status(500).json({
          success: false,
          error: 'خطأ في الخادم'
        });
      }
    };
  }
}

module.exports = new AuthMiddleware();
