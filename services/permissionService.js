/**
 * نظام الصلاحيات المتطور
 * Advanced Permission System
 * 
 * @author MiniMax Agent
 * @version 1.0.0
 */

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const databaseService = require('./databaseService');
const logger = require('../utils/logger');

class PermissionService {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'fallback-secret';
    this.jwtExpires = '7d';
    this.refreshTokenExpires = '30d';
    this.maxLoginAttempts = 5;
    this.lockoutTime = 30 * 60 * 1000; // 30 minutes
  }

  // =====================================
  //  إدارة المستخدمين
  // =====================================

  /**
   * تسجيل الدخول
   * @param {string} email - البريد الإلكتروني
   * @param {string} password - كلمة المرور
   * @param {object} deviceInfo - معلومات الجهاز
   * @param {string} ipAddress - عنوان IP
   * @returns {object} - نتيجة تسجيل الدخول
   */
  async login(email, password, deviceInfo = {}, ipAddress = null) {
    try {
      const client = await databaseService.getClient();
      
      // البحث عن المستخدم
      const userResult = await client.query(
        'SELECT * FROM users WHERE email = $1 AND is_active = true',
        [email]
      );

      if (userResult.rows.length === 0) {
        throw new Error('بيانات الدخول غير صحيحة');
      }

      const user = userResult.rows[0];

      // فحص قفل الحساب
      if (user.locked_until && new Date() < new Date(user.locked_until)) {
        const lockoutTime = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
        throw new Error(`الحساب مقفل. حاول مرة أخرى بعد ${lockoutTime} دقيقة`);
      }

      // فحص كلمة المرور
      const isValidPassword = await bcrypt.compare(password, user.password_hash);
      if (!isValidPassword) {
        // زيادة محاولات الدخول
        await this.incrementLoginAttempts(user.id, client);
        throw new Error('بيانات الدخول غير صحيحة');
      }

      // فحص التحقق بخطوتين
      if (user.two_factor_enabled) {
        const tempToken = this.generateTempToken(user.id);
        return {
          success: true,
          requiresTwoFactor: true,
          tempToken: tempToken,
          user: this.sanitizeUser(user)
        };
      }

      // تسجيل الدخول الناجح
      await this.handleSuccessfulLogin(user, deviceInfo, ipAddress, client);

      const tokens = await this.generateTokens(user.id);
      const userRoles = await this.getUserRoles(user.id);
      const userPermissions = await this.getUserPermissions(user.id);

      return {
        success: true,
        requiresTwoFactor: false,
        tokens: tokens,
        user: {
          ...this.sanitizeUser(user),
          roles: userRoles,
          permissions: userPermissions
        }
      };

    } catch (error) {
      logger.error('خطأ في تسجيل الدخول:', error);
      throw error;
    }
  }

  /**
   * التحقق من التحقق بخطوتين
   * @param {string} tempToken - رمز مؤقت
   * @param {string} code - رمز التحقق
   * @param {object} deviceInfo - معلومات الجهاز
   * @param {string} ipAddress - عنوان IP
   * @returns {object} - نتيجة التحقق
   */
  async verifyTwoFactor(tempToken, code, deviceInfo = {}, ipAddress = null) {
    try {
      const client = await databaseService.getClient();
      
      // التحقق من الرمز المؤقت
      const payload = jwt.verify(tempToken, this.jwtSecret);
      const userId = payload.sub;
      const userType = payload.type;

      if (userType !== 'two-factor') {
        throw new Error('رمز غير صالح');
      }

      // جلب بيانات المستخدم
      const userResult = await client.query(
        'SELECT * FROM users WHERE id = $1 AND is_active = true',
        [userId]
      );

      if (userResult.rows.length === 0) {
        throw new Error('مستخدم غير صالح');
      }

      const user = userResult.rows[0];

      // التحقق من رمز التحقق بخطوتين
      if (user.two_factor_secret) {
        const isValidCode = await this.verifyTwoFactorCode(user.two_factor_secret, code);
        if (!isValidCode) {
          throw new Error('رمز التحقق غير صحيح');
        }
      }

      // تسجيل الدخول الناجح
      await this.handleSuccessfulLogin(user, deviceInfo, ipAddress, client);

      const tokens = await this.generateTokens(user.id);
      const userRoles = await this.getUserRoles(user.id);
      const userPermissions = await this.getUserPermissions(user.id);

      return {
        success: true,
        tokens: tokens,
        user: {
          ...this.sanitizeUser(user),
          roles: userRoles,
          permissions: userPermissions
        }
      };

    } catch (error) {
      logger.error('خطأ في التحقق من التحقق بخطوتين:', error);
      throw error;
    }
  }

  /**
   * تسجيل الخروج
   * @param {string} token - رمز الوصول
   * @returns {boolean} - نجاح العملية
   */
  async logout(token) {
    try {
      const client = await databaseService.getClient();
      
      // استخراج session_id من الـ JWT
      const payload = jwt.verify(token, this.jwtSecret);
      
      // إلغاء تفعيل الجلسة
      await client.query(
        'UPDATE user_sessions SET is_active = false WHERE session_token = $1',
        [token]
      );

      logger.info('تم تسجيل الخروج بنجاح', { userId: payload.sub });
      return true;

    } catch (error) {
      logger.error('خطأ في تسجيل الخروج:', error);
      return false;
    }
  }

  // =====================================
  //  إدارة الأدوار والصلاحيات
  // =====================================

  /**
   * التحقق من الصلاحية
   * @param {string} userId - معرف المستخدم
   * @param {string} permission - اسم الصلاحية
   * @param {object} context - السياق الإضافي
   * @returns {boolean} - هل يملك الصلاحية
   */
  async hasPermission(userId, permission, context = {}) {
    try {
      const client = await databaseService.getClient();
      
      // التحقق من الصلاحية المباشرة
      const directPermission = await client.query(`
        SELECT COUNT(*) as count
        FROM user_roles ur
        JOIN role_permissions rp ON ur.role_id = rp.role_id
        JOIN permissions p ON rp.permission_id = p.id
        WHERE ur.user_id = $1 
          AND p.name = $2 
          AND ur.is_active = true 
          AND rp.is_active = true
          AND p.is_active = true
      `, [userId, permission]);

      if (parseInt(directPermission.rows[0].count) > 0) {
        // تسجيل الصلاحية في السجل
        await this.logPermission(userId, 'grant', permission, context, 'success');
        return true;
      }

      // تسجيل الصلاحية في السجل
      await this.logPermission(userId, 'deny', permission, context, 'failure');
      return false;

    } catch (error) {
      logger.error('خطأ في التحقق من الصلاحية:', error);
      return false;
    }
  }

  /**
   * التحقق من عدة صلاحيات (ALL)
   * @param {string} userId - معرف المستخدم
   * @param {array} permissions - قائمة الصلاحيات
   * @param {object} context - السياق الإضافي
   * @returns {boolean} - هل يملك جميع الصلاحيات
   */
  async hasAllPermissions(userId, permissions, context = {}) {
    for (const permission of permissions) {
      const hasPermission = await this.hasPermission(userId, permission, context);
      if (!hasPermission) {
        return false;
      }
    }
    return true;
  }

  /**
   * التحقق من عدة صلاحيات (ANY)
   * @param {string} userId - معرف المستخدم
   * @param {array} permissions - قائمة الصلاحيات
   * @param {object} context - السياق الإضافي
   * @returns {boolean} - هل يملك إحدى الصلاحيات
   */
  async hasAnyPermission(userId, permissions, context = {}) {
    for (const permission of permissions) {
      const hasPermission = await this.hasPermission(userId, permission, context);
      if (hasPermission) {
        return true;
      }
    }
    return false;
  }

  /**
   * جلب صلاحيات المستخدم
   * @param {string} userId - معرف المستخدم
   * @returns {array} - قائمة الصلاحيات
   */
  async getUserPermissions(userId) {
    try {
      const client = await databaseService.getClient();
      
      const result = await client.query(`
        SELECT DISTINCT p.name, p.display_name, p.description, p.category
        FROM user_roles ur
        JOIN role_permissions rp ON ur.role_id = rp.role_id
        JOIN permissions p ON rp.permission_id = p.id
        WHERE ur.user_id = $1 
          AND ur.is_active = true 
          AND rp.is_active = true
          AND p.is_active = true
        ORDER BY p.category, p.name
      `, [userId]);

      return result.rows;

    } catch (error) {
      logger.error('خطأ في جلب صلاحيات المستخدم:', error);
      return [];
    }
  }

  /**
   * جلب أدوار المستخدم
   * @param {string} userId - معرف المستخدم
   * @returns {array} - قائمة الأدوار
   */
  async getUserRoles(userId) {
    try {
      const client = await databaseService.getClient();
      
      const result = await client.query(`
        SELECT r.name, r.display_name, r.description, ur.assigned_at
        FROM user_roles ur
        JOIN roles r ON ur.role_id = r.id
        WHERE ur.user_id = $1 
          AND ur.is_active = true
          AND r.is_active = true
        ORDER BY ur.assigned_at DESC
      `, [userId]);

      return result.rows;

    } catch (error) {
      logger.error('خطأ في جلب أدوار المستخدم:', error);
      return [];
    }
  }

  // =====================================
  //  Middleware للـ Express
  // =====================================

  /**
   * middleware للتحقق من الصلاحية
   * @param {string} permission - اسم الصلاحية المطلوبة
   * @param {object} options - خيارات إضافية
   * @returns {function} - middleware function
   */
  requirePermission(permission, options = {}) {
    return async (req, res, next) => {
      try {
        const userId = req.user?.id;
        
        if (!userId) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        const hasPermission = await this.hasPermission(userId, permission, {
          route: req.path,
          method: req.method,
          userAgent: req.get('User-Agent'),
          ipAddress: req.ip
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
   * middleware للتحقق من عدة صلاحيات
   * @param {array} permissions - قائمة الصلاحيات
   * @param {string} mode - ALL أو ANY
   * @returns {function} - middleware function
   */
  requirePermissions(permissions, mode = 'ALL') {
    return async (req, res, next) => {
      try {
        const userId = req.user?.id;
        
        if (!userId) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        let hasRequiredPermissions;
        if (mode === 'ALL') {
          hasRequiredPermissions = await this.hasAllPermissions(userId, permissions, {
            route: req.path,
            method: req.method,
            userAgent: req.get('User-Agent'),
            ipAddress: req.ip
          });
        } else {
          hasRequiredPermissions = await this.hasAnyPermission(userId, permissions, {
            route: req.path,
            method: req.method,
            userAgent: req.get('User-Agent'),
            ipAddress: req.ip
          });
        }

        if (!hasRequiredPermissions) {
          return res.status(403).json({
            success: false,
            error: 'غير مصرح - الصلاحيات المطلوبة غير متوفرة'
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
   * middleware للتحقق من الدور
   * @param {string|array} roles - الأدوار المطلوبة
   * @returns {function} - middleware function
   */
  requireRole(roles) {
    return async (req, res, next) => {
      try {
        const userId = req.user?.id;
        
        if (!userId) {
          return res.status(401).json({
            success: false,
            error: 'غير مصرح - تسجيل الدخول مطلوب'
          });
        }

        const userRoles = await this.getUserRoles(userId);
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

  // =====================================
  //  وظائف مساعدة
  // =====================================

  /**
   * زيادة محاولات الدخول
   * @param {string} userId - معرف المستخدم
   * @param {object} client - عميل قاعدة البيانات
   */
  async incrementLoginAttempts(userId, client) {
    try {
      const userResult = await client.query(
        'SELECT login_attempts, locked_until FROM users WHERE id = $1',
        [userId]
      );

      const user = userResult.rows[0];
      const attempts = user.login_attempts + 1;
      let lockUntil = null;

      if (attempts >= this.maxLoginAttempts) {
        lockUntil = new Date(Date.now() + this.lockoutTime);
      }

      await client.query(
        'UPDATE users SET login_attempts = $1, locked_until = $2 WHERE id = $3',
        [attempts, lockUntil, userId]
      );

    } catch (error) {
      logger.error('خطأ في زيادة محاولات الدخول:', error);
    }
  }

  /**
   * التعامل مع تسجيل الدخول الناجح
   * @param {object} user - بيانات المستخدم
   * @param {object} deviceInfo - معلومات الجهاز
   * @param {string} ipAddress - عنوان IP
   * @param {object} client - عميل قاعدة البيانات
   */
  async handleSuccessfulLogin(user, deviceInfo, ipAddress, client) {
    try {
      // إعادة تعيين محاولات الدخول
      await client.query(
        'UPDATE users SET login_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1',
        [user.id]
      );

      // إنشاء جلسة جديدة
      const sessionToken = jwt.sign(
        { sub: user.id, type: 'session' },
        this.jwtSecret,
        { expiresIn: this.jwtExpires }
      );

      const refreshToken = jwt.sign(
        { sub: user.id, type: 'refresh' },
        this.jwtSecret,
        { expiresIn: this.refreshTokenExpires }
      );

      await client.query(
        'INSERT INTO user_sessions (user_id, session_token, refresh_token, device_info, ip_address, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL $7)',
        [user.id, sessionToken, refreshToken, deviceInfo, ipAddress, deviceInfo.userAgent, '7 days']
      );

      // تسجيل النشاط
      await client.query(
        'INSERT INTO activity_logs (user_id, action, resource, ip_address, user_agent, session_id) VALUES ($1, $2, $3, $4, $5, $6)',
        [user.id, 'login', 'auth', ipAddress, deviceInfo.userAgent, user.id]
      );

    } catch (error) {
      logger.error('خطأ في التعامل مع تسجيل الدخول الناجح:', error);
    }
  }

  /**
   * إنشاء رموز الوصول
   * @param {string} userId - معرف المستخدم
   * @returns {object} - رموز الوصول
   */
  async generateTokens(userId) {
    const accessToken = jwt.sign(
      { sub: userId, type: 'access' },
      this.jwtSecret,
      { expiresIn: this.jwtExpires }
    );

    const refreshToken = jwt.sign(
      { sub: userId, type: 'refresh' },
      this.jwtSecret,
      { expiresIn: this.refreshTokenExpires }
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.jwtExpires
    };
  }

  /**
   * إنشاء رمز مؤقت للتحقق بخطوتين
   * @param {string} userId - معرف المستخدم
   * @returns {string} - الرمز المؤقت
   */
  generateTempToken(userId) {
    return jwt.sign(
      { sub: userId, type: 'two-factor' },
      this.jwtSecret,
      { expiresIn: '5m' }
    );
  }

  /**
   * تسجيل الصلاحية في السجل
   * @param {string} userId - معرف المستخدم
   * @param {string} action - الإجراء
   * @param {string} permission - الصلاحية
   * @param {object} context - السياق
   * @param {string} result - النتيجة
   */
  async logPermission(userId, action, permission, context, result) {
    try {
      const client = await databaseService.getClient();
      
      await client.query(
        'INSERT INTO permission_logs (user_id, action, resource, resource_id, ip_address, user_agent, result, details) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [userId, action, 'permission', null, context.ipAddress, context.userAgent, result, context]
      );

    } catch (error) {
      logger.error('خطأ في تسجيل الصلاحية:', error);
    }
  }

  /**
   * تنظيف بيانات المستخدم
   * @param {object} user - بيانات المستخدم
   * @returns {object} - بيانات منظفة
   */
  sanitizeUser(user) {
    const { password_hash, two_factor_secret, two_factor_backup_codes, ...sanitized } = user;
    return sanitized;
  }

  /**
   * التحقق من رمز التحقق بخطوتين
   * @param {string} secret - السر
   * @param {string} code - الرمز
   * @returns {boolean} - صحة الرمز
   */
  async verifyTwoFactorCode(secret, code) {
    // هنا يمكن إضافة التحقق الفعلي برمز TOTP
    // للتبسيط، سنعتبر الرمز صحيحاً إذا كان 6 أرقام
    return /^\d{6}$/.test(code);
  }
}

module.exports = new PermissionService();
