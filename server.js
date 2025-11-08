const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const flash = require('express-flash');
const passport = require('passport');
const csrf = require('csurf');
const dotenv = require('dotenv');
const { fileURLToPath } = require('url');
const { dirname } = require('path');
const { createServer } = require('http');
const socketIO = require('socket.io');

dotenv.config();

//const __filename = fileURLToPath(require.main.filename);
//const __dirname = path.dirname(__filename);

// استيراد المسارات
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const adsRoutes = require('./routes/ads');
const requestsRoutes = require('./routes/requests');
const matchesRoutes = require('./routes/matches');
const sourcesRoutes = require('./routes/sources');
const automationRoutes = require('./routes/automation');
const wordpressRoutes = require('./routes/wordpress');
const whatsappRoutes = require('./routes/whatsapp');
const telegramRoutes = require('./routes/telegram');
const aiRoutes = require('./routes/ai');
const filtersRoutes = require('./routes/filters');
const settingsRoutes = require('./routes/settings');
const statisticsRoutes = require('./routes/statistics');
const notificationsRoutes = require('./routes/notifications');
const backupRoutes = require('./routes/backup');
const smartMatchesRoutes = require('./routes/smartMatches');
const databaseService = require('./services/databaseService');
const redisService = require('./services/redisService');
const whatsappService = require('./services/whatsappService');
const telegramService = require('./services/telegramService');
const aiService = require('./services/aiService');
const automationService = require('./services/automationService');
const notificationsService = require('./services/notificationsService');
const smartMatchService = require('./services/smartMatchService');
const smartMatchScheduler = require('./services/smartMatchScheduler');
const permissionService = require('./services/permissionService');
const authMiddleware = require('./middleware/auth');
const logger = require('./utils/logger');

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(cors({
  origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

app.use(compression());
app.use(morgan('combined', { stream: { write: message => logger.info(message.trim()) } }));

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  message: {
    error: 'تم تجاوز الحد المسموح من الطلبات. حاول مرة أخرى لاحقاً.'
  }
});

app.use('/api', limiter);

app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

if (isProduction) {
  app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: true,
      maxAge: parseInt(process.env.SESSION_MAX_AGE) || 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: 'strict'
    }
  }));
} else {
  app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      maxAge: parseInt(process.env.SESSION_MAX_AGE) || 24 * 60 * 60 * 1000,
      httpOnly: false,
      sameSite: 'lax'
    }
  }));
}

app.use(flash());
app.use(passport.initialize());
app.use(passport.session());

app.use(express.static(path.join(__dirname, 'public')));

const csrfProtection = csrf({ cookie: true });

app.use(csrfProtection);

app.use((req, res, next) => {
  res.locals.csrfToken = req.csrfToken();
  res.locals.user = req.user;
  res.locals.isAuthenticated = req.isAuthenticated();
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ads', adsRoutes);
app.use('/api/requests', requestsRoutes);
app.use('/api/matches', matchesRoutes);
app.use('/api/sources', sourcesRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/wordpress', wordpressRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/telegram', telegramRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/filters', filtersRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/statistics', statisticsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/smart-matches', smartMatchesRoutes);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/dashboard', (req, res) => {
  if (!req.isAuthenticated()) {
    return res.redirect('/login');
  }
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

app.get('/login', (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect('/dashboard');
  }
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/register', (req, res) => {
  if (req.isAuthenticated()) {
    return res.redirect('/dashboard');
  }
  res.sendFile(path.join(__dirname, 'views', 'register.html'));
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: '1.0.0',
    services: {
      database: databaseService.isConnected(),
      redis: redisService.isConnected(),
      whatsapp: whatsappService.isConnected(),
      telegram: telegramService.isConnected(),
      ai: aiService.isReady(),
      automation: automationService.isRunning(),
      smartMatch: smartMatchScheduler.isRunning()
    }
  });
});

app.use((err, req, res, next) => {
  logger.error('خطأ غير معالج:', err);
  res.status(err.status || 500).json({
    error: isProduction ? 'حدث خطأ في الخادم' : err.message,
    timestamp: new Date().toISOString()
  });
});

app.use((req, res) => {
  res.status(404).json({
    error: 'الصفحة غير موجودة',
    timestamp: new Date().toISOString()
  });
});

async function initializeServices() {
  try {
    logger.info('بدء تشغيل الخدمات...');

    await databaseService.initialize();
    logger.info('خدمة قاعدة البيانات متصلة');

    await redisService.initialize();
    logger.info('خدمة Redis متصلة');

    await aiService.initialize();
    logger.info('خدمة الذكاء الاصطناعي جاهزة');

    const whatsapp = await whatsappService.initialize();
    if (whatsapp) {
      logger.info('خدمة واتساب متصلة');
    }

    await telegramService.initialize();
    logger.info('خدمة تليجرام جاهزة');

    await automationService.start();
    logger.info('خدمة الأتمتة تعمل');

    await notificationsService.initialize();
    logger.info('خدمة الإشعارات جاهزة');

    await smartMatchScheduler.initialize();
    logger.info('جدولة المطابقة الذكية تعمل');

    logger.info('جميع الخدمات تعمل بنجاح');
  } catch (error) {
    logger.error('فشل في تشغيل الخدمات:', error);
    process.exit(1);
  }
}

const server = app.listen(PORT, () => {
  logger.info(`الخادم يعمل على المنفذ ${PORT}`);
  logger.info(`الواجهة الرئيسية: http://localhost:${PORT}`);
  logger.info(`لوحة التحكم: http://localhost:${PORT}/dashboard`);
  logger.info(`واجهة برمجة التطبيقات: http://localhost:${PORT}/api`);
});

const io = require('socket.io')(server, {
  cors: {
    origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
    methods: ['GET', 'POST']
  }
});

global.io = io;

io.on('connection', (socket) => {
  logger.info('عميل متصل:', socket.id);

  socket.on('join-room', (room) => {
    socket.join(room);
    logger.info(`العميل ${socket.id} انضم إلى الغرفة: ${room}`);
  });

  socket.on('disconnect', () => {
    logger.info('عميل منقطع:', socket.id);
  });
});

const gracefulShutdown = () => {
  logger.info('بدء الإغلاق الآمن...');

  server.close(() => {
    logger.info('تم إغلاق الخادم');
  });

  databaseService.close();
  redisService.close();
  whatsappService.disconnect();
  telegramService.stop();
  automationService.stop();
  notificationsService.stop();
  smartMatchScheduler.stop();

  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

process.on('uncaughtException', (error) => {
  logger.error('استثناء غير معلوم:', error);
  gracefulShutdown();
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('رفض غير معالج:', reason);
  logger.error('في الوعد:', promise);
  gracefulShutdown();
});

initializeServices();

module.exports = app;