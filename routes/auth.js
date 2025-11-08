const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');
const databaseService = require('../services/databaseService');
const permissionService = require('../services/permissionService');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    error: 'تم تجاوز الحد المسموح من محاولات تسجيل الدخول. حاول مرة أخرى لاحقاً.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: {
    error: 'تم تجاوز الحد المسموح من محاولات التسجيل. حاول مرة أخرى لاحقاً.'
  }
});

router.post('/register', registerLimiter, [
  body('username')
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage('اسم المستخدم يجب أن يكون بين 3 و 50 حرف')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('اسم المستخدم يمكن أن يحتوي على أحرف وأرقام وشرطة سفلية فقط'),
  
  body('email')
    .trim()
    .isEmail()
    .withMessage('البريد الإلكتروني غير صحيح')
    .normalizeEmail(),
  
  body('password')
    .isLength({ min: 8 })
    .withMessage('كلمة المرور يجب أن تكون 8 أحرف على الأقل')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('كلمة المرور يجب أن تحتوي على حرف كبير وصغير ورقم ورمز خاص'),
  
  body('full_name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('الاسم الكامل يجب أن يكون بين 2 و 100 حرف'),
  
  body('phone')
    .optional()
    .matches(/^[\+]?[0-9\s\-\(\)]+$/)
    .withMessage('رقم الهاتف غير صحيح')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { username, email, password, full_name, phone, role = 'user' } = req.body;

    const existingUser = await databaseService.getUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        error: 'البريد الإلكتروني مستخدم بالفعل'
      });
    }

    const existingUsername = await databaseService.getUserByUsername(username);
    if (existingUsername) {
      return res.status(409).json({
        error: 'اسم المستخدم مستخدم بالفعل'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const userData = {
      username,
      email,
      password_hash: hashedPassword,
      full_name,
      phone,
      role
    };

    const user = await databaseService.createUser(userData);

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    const refreshToken = jwt.sign(
      { userId: user.id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
    );

    logger.info(`تم تسجيل مستخدم جديد: ${user.username}`);

    res.status(201).json({
      message: 'تم تسجيل الحساب بنجاح',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role: user.role
      },
      token,
      refreshToken
    });
  } catch (error) {
    logger.error('خطأ في التسجيل:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/login', authLimiter, [
  body('email')
    .trim()
    .isEmail()
    .withMessage('البريد الإلكتروني غير صحيح')
    .normalizeEmail(),
  
  body('password')
    .notEmpty()
    .withMessage('كلمة المرور مطلوبة')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { email, password } = req.body;

    const user = await databaseService.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({
        error: 'بيانات الدخول غير صحيحة'
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        error: 'الحساب معطل'
      });
    }

    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        error: 'بيانات الدخول غير صحيحة'
      });
    }

    await databaseService.updateUser(user.id, {
      last_login_at: new Date()
    });

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    const refreshToken = jwt.sign(
      { userId: user.id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
    );

    logger.info(`تسجيل دخول: ${user.username}`);

    res.json({
      message: 'تم تسجيل الدخول بنجاح',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role: user.role
      },
      token,
      refreshToken
    });
  } catch (error) {
    logger.error('خطأ في تسجيل الدخول:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/refresh', [
  body('refreshToken')
    .notEmpty()
    .withMessage('رمز التحديث مطلوب')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { refreshToken } = req.body;

    try {
      const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
      const user = await databaseService.getUserById(decoded.userId);
      
      if (!user || !user.is_active) {
        return res.status(401).json({
          error: 'رمز التحديث غير صالح'
        });
      }

      const newToken = jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
      );

      const newRefreshToken = jwt.sign(
        { userId: user.id },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' }
      );

      res.json({
        token: newToken,
        refreshToken: newRefreshToken
      });
    } catch (error) {
      return res.status(401).json({
        error: 'رمز التحديث منتهي الصلاحية'
      });
    }
  } catch (error) {
    logger.error('خطأ في تحديث الرمز:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/logout', authenticateToken, async (req, res) => {
  try {
    logger.info(`تسجيل خروج: ${req.user.username}`);
    
    res.json({
      message: 'تم تسجيل الخروج بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تسجيل الخروج:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.get('/me', authenticateToken, async (req, res) => {
  try {
    const user = await databaseService.getUserById(req.user.userId);
    
    if (!user) {
      return res.status(404).json({
        error: 'المستخدم غير موجود'
      });
    }

    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role,
        is_active: user.is_active,
        last_login_at: user.last_login_at,
        created_at: user.created_at
      }
    });
  } catch (error) {
    logger.error('خطأ في جلب بيانات المستخدم:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.put('/profile', authenticateToken, [
  body('full_name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('الاسم الكامل يجب أن يكون بين 2 و 100 حرف'),
  
  body('phone')
    .optional()
    .matches(/^[\+]?[0-9\s\-\(\)]+$/)
    .withMessage('رقم الهاتف غير صحيح'),
  
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('البريد الإلكتروني غير صحيح')
    .normalizeEmail()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { full_name, phone, email } = req.body;
    const updateData = {};

    if (full_name) updateData.full_name = full_name;
    if (phone) updateData.phone = phone;

    if (email && email !== req.user.email) {
      const existingUser = await databaseService.getUserByEmail(email);
      if (existingUser) {
        return res.status(409).json({
          error: 'البريد الإلكتروني مستخدم بالفعل'
        });
      }
      updateData.email = email;
    }

    const updatedUser = await databaseService.updateUser(req.user.userId, updateData);

    logger.info(`تحديث ملف شخصي: ${updatedUser.username}`);

    res.json({
      message: 'تم تحديث الملف الشخصي بنجاح',
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
        full_name: updatedUser.full_name,
        phone: updatedUser.phone,
        role: updatedUser.role
      }
    });
  } catch (error) {
    logger.error('خطأ في تحديث الملف الشخصي:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/change-password', authenticateToken, [
  body('currentPassword')
    .notEmpty()
    .withMessage('كلمة المرور الحالية مطلوبة'),
  
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('كلمة المرور يجب أن تحتوي على حرف كبير وصغير ورقم ورمز خاص'),
  
  body('confirmPassword')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('تأكيد كلمة المرور غير متطابق');
      }
      return true;
    })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { currentPassword, newPassword } = req.body;
    const user = await databaseService.getUserById(req.user.userId);

    const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        error: 'كلمة المرور الحالية غير صحيحة'
      });
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 12);
    await databaseService.updateUser(req.user.userId, {
      password_hash: hashedNewPassword
    });

    logger.info(`تغيير كلمة مرور: ${user.username}`);

    res.json({
      message: 'تم تغيير كلمة المرور بنجاح'
    });
  } catch (error) {
    logger.error('خطأ في تغيير كلمة المرور:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/forgot-password', [
  body('email')
    .trim()
    .isEmail()
    .withMessage('البريد الإلكتروني غير صحيح')
    .normalizeEmail()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { email } = req.body;
    const user = await databaseService.getUserByEmail(email);

    if (!user) {
      return res.status(404).json({
        error: 'المستخدم غير موجود'
      });
    }

    const resetToken = jwt.sign(
      { userId: user.id, purpose: 'password-reset' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    logger.info(`طلب إعادة تعيين كلمة مرور: ${email}`);

    res.json({
      message: 'إذا كان البريد الإلكتروني موجود، ستتلقى تعليمات إعادة التعيين'
    });
  } catch (error) {
    logger.error('خطأ في طلب إعادة تعيين كلمة المرور:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

router.post('/reset-password', [
  body('token')
    .notEmpty()
    .withMessage('رمز إعادة التعيين مطلوب'),
  
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('كلمة المرور يجب أن تحتوي على حرف كبير وصغير ورقم ورمز خاص'),
  
  body('confirmPassword')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('تأكيد كلمة المرور غير متطابق');
      }
      return true;
    })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'بيانات غير صحيحة',
        details: errors.array()
      });
    }

    const { token, newPassword } = req.body;

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      if (decoded.purpose !== 'password-reset') {
        return res.status(400).json({
          error: 'رمز إعادة التعيين غير صالح'
        });
      }

      const user = await databaseService.getUserById(decoded.userId);
      if (!user) {
        return res.status(404).json({
          error: 'المستخدم غير موجود'
        });
      }

      const hashedNewPassword = await bcrypt.hash(newPassword, 12);
      await databaseService.updateUser(user.id, {
        password_hash: hashedNewPassword
      });

      logger.info(`إعادة تعيين كلمة مرور: ${user.username}`);

      res.json({
        message: 'تم إعادة تعيين كلمة المرور بنجاح'
      });
    } catch (error) {
      return res.status(400).json({
        error: 'رمز إعادة التعيين منتهي الصلاحية'
      });
    }
  } catch (error) {
    logger.error('خطأ في إعادة تعيين كلمة المرور:', error);
    res.status(500).json({
      error: 'حدث خطأ في الخادم'
    });
  }
});

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      error: 'رمز الوصول مطلوب'
    });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({
        error: 'رمز الوصول غير صالح'
      });
    }

    req.user = user;
    next();
  });
}

module.exports = router;