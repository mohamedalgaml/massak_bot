const databaseService = require('../services/databaseService');
const logger = require('../utils/logger');

async function updateDatabaseForSmartMatching() {
  try {
    logger.info('بدء تحديث قاعدة البيانات للمطابقة الذكية...');

    await createUserInteractionsTable();
    await createSystemReportsTable();
    await updateMatchesTable();
    await updateNotificationsTable();
    await createIndexes();
    await addSampleData();

    logger.info('تم تحديث قاعدة البيانات بنجاح');
  } catch (error) {
    logger.error('خطأ في تحديث قاعدة البيانات:', error);
    throw error;
  }
}

async function createUserInteractionsTable() {
  const query = `
    CREATE TABLE IF NOT EXISTS user_match_interactions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      match_id INTEGER NOT NULL,
      interaction_type VARCHAR(50) NOT NULL CHECK (interaction_type IN ('viewed', 'contacted', 'rejected', 'favorited')),
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  
  await databaseService.query(query);
  logger.info('تم إنشاء جدول تفاعلات المستخدم');
}

async function createSystemReportsTable() {
  const query = `
    CREATE TABLE IF NOT EXISTS system_reports (
      id SERIAL PRIMARY KEY,
      report_type VARCHAR(50) NOT NULL,
      report_data JSONB NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  
  await databaseService.query(query);
  logger.info('تم إنشاء جدول تقارير النظام');
}

async function updateMatchesTable() {
  const queries = [
    `
      ALTER TABLE matches 
      ADD COLUMN IF NOT EXISTS ai_analysis JSONB,
      ADD COLUMN IF NOT EXISTS match_details JSONB,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_matches_ai_analysis 
      ON matches USING GIN (ai_analysis)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_matches_updated_at 
      ON matches (updated_at)
    `
  ];

  for (const query of queries) {
    await databaseService.query(query);
  }
  
  logger.info('تم تحديث جدول المطابقات');
}

async function updateNotificationsTable() {
  const query = `
    ALTER TABLE notifications 
    ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMP
  `;
  
  await databaseService.query(query);
  logger.info('تم تحديث جدول الإشعارات');
}

async function createIndexes() {
  const indexes = [
    `
      CREATE INDEX IF NOT EXISTS idx_user_match_interactions_user_id 
      ON user_match_interactions (user_id)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_user_match_interactions_match_id 
      ON user_match_interactions (match_id)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_user_match_interactions_type 
      ON user_match_interactions (interaction_type)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_system_reports_type 
      ON system_reports (report_type)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_system_reports_created_at 
      ON system_reports (created_at)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_notifications_is_read 
      ON notifications (is_read)
    `,
    `
      CREATE INDEX IF NOT EXISTS idx_matches_confidence_score 
      ON matches (confidence_score)
    `
  ];

  for (const index of indexes) {
    await databaseService.query(index);
  }
  
  logger.info('تم إنشاء الفهارس المطلوبة');
}

async function addSampleData() {
  try {
    const sampleUsers = [
      { name: 'أحمد محمد', email: 'ahmed@example.com', phone: '+966501234567', role: 'customer' },
      { name: 'فاطمة علي', email: 'fatima@example.com', phone: '+966507654321', role: 'customer' },
      { name: 'محمد السعد', email: 'mohamed@example.com', phone: '+966502468135', role: 'broker' }
    ];

    for (const user of sampleUsers) {
      try {
        const checkQuery = 'SELECT id FROM users WHERE email = $1';
        const existing = await databaseService.query(checkQuery, [user.email]);
        
        if (existing.rows.length === 0) {
          const insertQuery = `
            INSERT INTO users (name, email, phone, role, is_active, created_at)
            VALUES ($1, $2, $3, $4, true, CURRENT_TIMESTAMP)
            RETURNING id
          `;
          await databaseService.query(insertQuery, [
            user.name, user.email, user.phone, user.role
          ]);
        }
      } catch (error) {
        logger.warn(`خطأ في إضافة المستخدم ${user.email}:`, error.message);
      }
    }

    const sampleRequests = [
      {
        user_id: 1,
        property_type: 'apartment',
        preferred_locations: 'الرياض,الملز',
        budget_min: 300000,
        budget_max: 500000,
        preferred_area_min: 100,
        preferred_area_max: 150,
        description: 'شقة سكنية في الرياض، مطلوب موقع جيد مع المواصلات'
      },
      {
        user_id: 2,
        property_type: 'villa',
        preferred_locations: 'جدة,الفيصلية',
        budget_min: 800000,
        budget_max: 1200000,
        preferred_area_min: 250,
        preferred_area_max: 350,
        description: 'فيلا عائلية في جدة، مطلوب حديقة وموقف سيارات'
      }
    ];

    for (const request of sampleRequests) {
      try {
        const checkQuery = 'SELECT id FROM requests WHERE created_by = $1 AND property_type = $2';
        const existing = await databaseService.query(checkQuery, [
          request.user_id, request.property_type
        ]);
        
        if (existing.rows.length === 0) {
          const insertQuery = `
            INSERT INTO requests (
              created_by, property_type, preferred_locations, budget_min, budget_max,
              preferred_area_min, preferred_area_max, description, status, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', CURRENT_TIMESTAMP)
            RETURNING id
          `;
          await databaseService.query(insertQuery, [
            request.user_id, request.property_type, request.preferred_locations,
            request.budget_min, request.budget_max, request.preferred_area_min,
            request.preferred_area_max, request.description
          ]);
        }
      } catch (error) {
        logger.warn('خطأ في إضافة طلب عينة:', error.message);
      }
    }

    const sampleAds = [
      {
        user_id: 3,
        property_type: 'apartment',
        location: 'الرياض - الملز',
        price: 420000,
        area: 120,
        description: 'شقة جديدة 3 غرف نوم، 2 حمام، موقف سيارات، أمن 24 ساعة',
        status: 'active',
        is_published: true
      },
      {
        user_id: 3,
        property_type: 'villa',
        location: 'جدة - الفيصلية',
        price: 950000,
        area: 300,
        description: 'فيلا مستقلة 5 غرف، حديقة كبيرة، مسبح، موقف 3 سيارات',
        status: 'active',
        is_published: true
      }
    ];

    for (const ad of sampleAds) {
      try {
        const checkQuery = 'SELECT id FROM ads WHERE created_by = $1 AND property_type = $2 AND location = $3';
        const existing = await databaseService.query(checkQuery, [
          ad.user_id, ad.property_type, ad.location
        ]);
        
        if (existing.rows.length === 0) {
          const insertQuery = `
            INSERT INTO ads (
              created_by, property_type, location, price, area, description,
              status, is_published, created_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
            RETURNING id
          `;
          await databaseService.query(insertQuery, [
            ad.user_id, ad.property_type, ad.location, ad.price,
            ad.area, ad.description, ad.status, ad.is_published
          ]);
        }
      } catch (error) {
        logger.warn('خطأ في إضافة إعلان عينة:', error.message);
      }
    }

    logger.info('تم إضافة البيانات التجريبية');

  } catch (error) {
    logger.warn('خطأ في إضافة البيانات التجريبية:', error.message);
  }
}

if (require.main === module) {
  updateDatabaseForSmartMatching()
    .then(() => {
      logger.info('انتهى تحديث قاعدة البيانات');
      process.exit(0);
    })
    .catch((error) => {
      logger.error('فشل في تحديث قاعدة البيانات:', error);
      process.exit(1);
    });
}

module.exports = {
  updateDatabaseForSmartMatching,
  createUserInteractionsTable,
  createSystemReportsTable,
  updateMatchesTable,
  updateNotificationsTable,
  createIndexes,
  addSampleData
};