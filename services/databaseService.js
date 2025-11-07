const { Pool } = require('pg');
const { Sequelize } = require('sequelize');
const logger = require('../utils/logger');

class DatabaseService {
  constructor() {
    this.pool = null;
    this.sequelize = null;
    this.isConnected = false;
  }

  initialize() {
    try {
      this.pool = new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME || 'realestate_automation',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        ssl: process.env.DB_SSL === 'true',
        min: parseInt(process.env.DB_POOL_MIN) || 2,
        max: parseInt(process.env.DB_POOL_MAX) || 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2000,
        maxUses: 7500
      });

      this.sequelize = new Sequelize(
        process.env.DB_NAME || 'realestate_automation',
        process.env.DB_USER || 'postgres',
        process.env.DB_PASSWORD,
        {
          host: process.env.DB_HOST || 'localhost',
          port: parseInt(process.env.DB_PORT) || 5432,
          dialect: 'postgres',
          logging: false,
          pool: {
            max: parseInt(process.env.DB_POOL_MAX) || 20,
            min: parseInt(process.env.DB_POOL_MIN) || 2,
            acquire: 30000,
            idle: 10000
          }
        }
      );

      this.setupEventListeners();
      
      return this.testConnection();
    } catch (error) {
      logger.error('فشل في تهيئة خدمة قاعدة البيانات:', error);
      throw error;
    }
  }

  setupEventListeners() {
    this.pool.on('connect', () => {
      logger.info('تم الاتصال بقاعدة البيانات');
    });

    this.pool.on('error', (err) => {
      logger.error('خطأ في قاعدة البيانات:', err);
    });

    this.pool.on('remove', () => {
      logger.info('تم قطع الاتصال بقاعدة البيانات');
    });
  }

  async testConnection() {
    try {
      const client = await this.pool.connect();
      const result = await client.query('SELECT NOW()');
      client.release();
      
      this.isConnected = true;
      logger.info('تم الاتصال بقاعدة البيانات بنجاح:', result.rows[0].now);
      return true;
    } catch (error) {
      this.isConnected = false;
      logger.error('فشل في الاتصال بقاعدة البيانات:', error);
      throw error;
    }
  }

  async query(text, params) {
    if (!this.isConnected) {
      await this.testConnection();
    }

    const start = Date.now();
    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;
      
      if (duration > 5000) {
        logger.warn('استعلام بطيء في قاعدة البيانات:', { text, duration, params });
      }
      
      return result;
    } catch (error) {
      logger.error('خطأ في تنفيذ الاستعلام:', { text, params, error });
      throw error;
    }
  }

  async transaction(callback) {
    const client = await this.pool.connect();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.isConnected = false;
      logger.info('تم إغلاق الاتصال بقاعدة البيانات');
    }

    if (this.sequelize) {
      await this.sequelize.close();
    }
  }

  async getUsers(filters = {}) {
    const { page = 1, limit = 20, search, role, is_active } = filters;
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (search) {
      whereClause += ` AND (full_name ILIKE $${paramIndex} OR email ILIKE $${paramIndex} OR username ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (role) {
      whereClause += ` AND role = $${paramIndex}`;
      params.push(role);
      paramIndex++;
    }

    if (is_active !== undefined) {
      whereClause += ` AND is_active = $${paramIndex}`;
      params.push(is_active);
      paramIndex++;
    }

    const countQuery = `SELECT COUNT(*) as total FROM users ${whereClause}`;
    const dataQuery = `
      SELECT id, username, email, full_name, phone, role, is_active, last_login_at, created_at 
      FROM users 
      ${whereClause} 
      ORDER BY created_at DESC 
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      this.query(countQuery, params),
      this.query(dataQuery, [...params, limit, offset])
    ]);

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].total),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countResult.rows[0].total / limit)
    };
  }

  async createUser(userData) {
    const {
      username,
      email,
      password_hash,
      full_name,
      phone,
      role = 'user'
    } = userData;

    const query = `
      INSERT INTO users (username, email, password_hash, full_name, phone, role)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, username, email, full_name, phone, role, is_active, created_at
    `;

    const result = await this.query(query, [
      username,
      email,
      password_hash,
      full_name,
      phone,
      role
    ]);

    return result.rows[0];
  }

  async updateUser(userId, updateData) {
    const fields = [];
    const values = [];
    let paramIndex = 1;

    Object.keys(updateData).forEach(key => {
      if (updateData[key] !== undefined) {
        fields.push(`${key} = $${paramIndex}`);
        values.push(updateData[key]);
        paramIndex++;
      }
    });

    if (fields.length === 0) {
      throw new Error('لا توجد حقول للتحديث');
    }

    const query = `
      UPDATE users 
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP 
      WHERE id = $${paramIndex}
      RETURNING id, username, email, full_name, phone, role, is_active, last_login_at, created_at
    `;

    values.push(userId);
    const result = await this.query(query, values);
    return result.rows[0];
  }

  async getUserById(userId) {
    const query = `
      SELECT id, username, email, full_name, phone, role, is_active, last_login_at, created_at
      FROM users WHERE id = $1
    `;
    const result = await this.query(query, [userId]);
    return result.rows[0] || null;
  }

  async getUserByEmail(email) {
    const query = `
      SELECT * FROM users WHERE email = $1
    `;
    const result = await this.query(query, [email]);
    return result.rows[0] || null;
  }

  async getUserByUsername(username) {
    const query = `
      SELECT * FROM users WHERE username = $1
    `;
    const result = await this.query(query, [username]);
    return result.rows[0] || null;
  }

  async createAd(adData) {
    const fields = [];
    const placeholders = [];
    const values = [];
    let paramIndex = 1;

    Object.keys(adData).forEach(key => {
      if (adData[key] !== undefined) {
        fields.push(key);
        placeholders.push(`$${paramIndex}`);
        values.push(adData[key]);
        paramIndex++;
      }
    });

    const query = `
      INSERT INTO ads (${fields.join(', ')})
      VALUES (${placeholders.join(', ')})
      RETURNING *
    `;

    const result = await this.query(query, values);
    return result.rows[0];
  }

  async getAds(filters = {}) {
    const {
      page = 1,
      limit = 20,
      status,
      category,
      property_type,
      location_city,
      search,
      date_from,
      date_to,
      min_price,
      max_price
    } = filters;

    const offset = (page - 1) * limit;
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      whereClause += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (category) {
      whereClause += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (property_type) {
      whereClause += ` AND property_type = $${paramIndex}`;
      params.push(property_type);
      paramIndex++;
    }

    if (location_city) {
      whereClause += ` AND location_city ILIKE $${paramIndex}`;
      params.push(`%${location_city}%`);
      paramIndex++;
    }

    if (search) {
      whereClause += ` AND (text_original ILIKE $${paramIndex} OR normalized_text ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (date_from) {
      whereClause += ` AND created_at >= $${paramIndex}`;
      params.push(date_from);
      paramIndex++;
    }

    if (date_to) {
      whereClause += ` AND created_at <= $${paramIndex}`;
      params.push(date_to);
      paramIndex++;
    }

    if (min_price !== undefined) {
      whereClause += ` AND price_min >= $${paramIndex}`;
      params.push(min_price);
      paramIndex++;
    }

    if (max_price !== undefined) {
      whereClause += ` AND price_max <= $${paramIndex}`;
      params.push(max_price);
      paramIndex++;
    }

    const countQuery = `SELECT COUNT(*) as total FROM ads ${whereClause}`;
    const dataQuery = `
      SELECT a.*, s.name as source_name, s.type as source_type
      FROM ads a
      LEFT JOIN whatsapp_sources s ON a.source_id = s.id
      ${whereClause}
      ORDER BY a.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      this.query(countQuery, params),
      this.query(dataQuery, [...params, limit, offset])
    ]);

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].total),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countResult.rows[0].total / limit)
    };
  }

  async updateAdStatus(adId, status, moderation_notes, moderated_by) {
    const query = `
      UPDATE ads 
      SET status = $1, moderation_notes = $2, moderated_by = $3, moderation_at = CURRENT_TIMESTAMP
      WHERE id = $4
      RETURNING *
    `;

    const result = await this.query(query, [status, moderation_notes, moderated_by, adId]);
    return result.rows[0];
  }

  async getDashboardStats() {
    const queries = [
      { name: 'total_ads', query: 'SELECT COUNT(*) as count FROM ads' },
      { name: 'pending_ads', query: 'SELECT COUNT(*) as count FROM ads WHERE moderation_status = \'pending\'' },
      { name: 'approved_ads', query: 'SELECT COUNT(*) as count FROM ads WHERE moderation_status = \'approved\'' },
      { name: 'rejected_ads', query: 'SELECT COUNT(*) as count FROM ads WHERE moderation_status = \'rejected\'' },
      { name: 'total_requests', query: 'SELECT COUNT(*) as count FROM requests WHERE status = \'active\'' },
      { name: 'active_matches', query: 'SELECT COUNT(*) as count FROM matches WHERE status = \'pending\'' },
      { name: 'active_sources', query: 'SELECT COUNT(*) as count FROM whatsapp_sources WHERE is_active = true' },
      { name: 'today_ads', query: 'SELECT COUNT(*) as count FROM ads WHERE DATE(created_at) = CURRENT_DATE' },
      { name: 'today_matches', query: 'SELECT COUNT(*) as count FROM matches WHERE DATE(created_at) = CURRENT_DATE' }
    ];

    const results = {};
    
    for (const { name, query } of queries) {
      try {
        const result = await this.query(query);
        results[name] = parseInt(result.rows[0].count);
      } catch (error) {
        logger.error(`خطأ في إحصائية ${name}:`, error);
        results[name] = 0;
      }
    }

    return results;
  }

  async getDailyStats(days = 7) {
    const query = `
      SELECT date, ads_scraped, ads_approved, ads_rejected, 
             matches_found, matches_accepted, active_sources
      FROM daily_statistics 
      WHERE date >= CURRENT_DATE - INTERVAL '${days} days'
      ORDER BY date DESC
    `;

    const result = await this.query(query);
    return result.rows;
  }

  async getTopCategories() {
    const query = `
      SELECT category, COUNT(*) as count
      FROM ads 
      WHERE status = 'active' 
      GROUP BY category 
      ORDER BY count DESC 
      LIMIT 10
    `;

    const result = await this.query(query);
    return result.rows;
  }

  async getTopLocations() {
    const query = `
      SELECT location_city, COUNT(*) as count
      FROM ads 
      WHERE status = 'active' AND location_city IS NOT NULL
      GROUP BY location_city 
      ORDER BY count DESC 
      LIMIT 10
    `;

    const result = await this.query(query);
    return result.rows;
  }

  async getSourceStats() {
    const query = `
      SELECT s.name, s.type, s.is_active, 
             COUNT(a.id) as total_ads,
             COUNT(CASE WHEN a.created_at >= CURRENT_DATE THEN 1 END) as today_ads
      FROM whatsapp_sources s
      LEFT JOIN ads a ON s.id = a.source_id
      GROUP BY s.id, s.name, s.type, s.is_active
      ORDER BY total_ads DESC
    `;

    const result = await this.query(query);
    return result.rows;
  }

  async checkDuplicateAd(sourceId, normalizedText, timeWindow = 24) {
    const query = `
      SELECT id FROM ads 
      WHERE source_id = $1 
        AND normalized_text = $2 
        AND created_at >= CURRENT_TIMESTAMP - INTERVAL '${timeWindow} hours'
      LIMIT 1
    `;

    const result = await this.query(query, [sourceId, normalizedText]);
    return result.rows.length > 0;
  }

  async createMatch(matchData) {
    const {
      ad_id,
      request_id,
      match_type,
      match_score,
      confidence_level,
      location_score,
      price_score,
      area_score,
      feature_score,
      property_type_score,
      match_details
    } = matchData;

    const query = `
      INSERT INTO matches (
        ad_id, request_id, match_type, match_score, confidence_level,
        location_score, price_score, area_score, feature_score, property_type_score,
        match_details
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (ad_id, request_id) DO UPDATE
      SET match_score = EXCLUDED.match_score,
          confidence_level = EXCLUDED.confidence_level,
          match_details = EXCLUDED.match_details,
          updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `;

    const result = await this.query(query, [
      ad_id,
      request_id,
      match_type,
      match_score,
      confidence_level,
      location_score,
      price_score,
      area_score,
      feature_score,
      property_type_score,
      match_details
    ]);

    return result.rows[0];
  }

  async getMatches(filters = {}) {
    const {
      page = 1,
      limit = 20,
      status,
      min_score,
      match_type,
      date_from,
      date_to
    } = filters;

    const offset = (page - 1) * limit;
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      whereClause += ` AND m.status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (min_score) {
      whereClause += ` AND m.match_score >= $${paramIndex}`;
      params.push(min_score);
      paramIndex++;
    }

    if (match_type) {
      whereClause += ` AND m.match_type = $${paramIndex}`;
      params.push(match_type);
      paramIndex++;
    }

    if (date_from) {
      whereClause += ` AND m.created_at >= $${paramIndex}`;
      params.push(date_from);
      paramIndex++;
    }

    if (date_to) {
      whereClause += ` AND m.created_at <= $${paramIndex}`;
      params.push(date_to);
      paramIndex++;
    }

    const countQuery = `SELECT COUNT(*) as total FROM matches m ${whereClause}`;
    const dataQuery = `
      SELECT m.*, 
             a.text_original as ad_title, a.category as ad_category, a.price_min, a.location_city,
             r.title as request_title, r.budget_min as request_budget_min
      FROM matches m
      JOIN ads a ON m.ad_id = a.id
      JOIN requests r ON m.request_id = r.id
      ${whereClause}
      ORDER BY m.match_score DESC, m.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      this.query(countQuery, params),
      this.query(dataQuery, [...params, limit, offset])
    ]);

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].total),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countResult.rows[0].total / limit)
    };
  }

  async updateMatchStatus(matchId, status, userId, reason) {
    const query = `
      UPDATE matches 
      SET status = $1, 
          ${status === 'accepted' ? 'accepted_by' : 'rejected_by'} = $2,
          ${status === 'accepted' ? 'accepted_at' : 'rejected_at'} = CURRENT_TIMESTAMP,
          ${status === 'rejected' ? 'rejection_reason' : ''} = $3,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $4
      RETURNING *
    `;

    const params = [status, userId, reason || null, matchId];
    const result = await this.query(query, params);
    return result.rows[0];
  }

  async createRequest(requestData) {
    const fields = [];
    const placeholders = [];
    const values = [];
    let paramIndex = 1;

    Object.keys(requestData).forEach(key => {
      if (requestData[key] !== undefined) {
        fields.push(key);
        placeholders.push(`$${paramIndex}`);
        values.push(requestData[key]);
        paramIndex++;
      }
    });

    const query = `
      INSERT INTO requests (${fields.join(', ')})
      VALUES (${placeholders.join(', ')})
      RETURNING *
    `;

    const result = await this.query(query, values);
    return result.rows[0];
  }

  async getRequests(filters = {}) {
    const {
      page = 1,
      limit = 20,
      status,
      category,
      property_type,
      priority
    } = filters;

    const offset = (page - 1) * limit;
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      whereClause += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (category) {
      whereClause += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (property_type) {
      whereClause += ` AND property_type = $${paramIndex}`;
      params.push(property_type);
      paramIndex++;
    }

    if (priority) {
      whereClause += ` AND priority = $${paramIndex}`;
      params.push(priority);
      paramIndex++;
    }

    const countQuery = `SELECT COUNT(*) as total FROM requests ${whereClause}`;
    const dataQuery = `
      SELECT r.*, u.full_name as requester_name, u.email as requester_email
      FROM requests r
      LEFT JOIN users u ON r.requester_id = u.id
      ${whereClause}
      ORDER BY r.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const [countResult, dataResult] = await Promise.all([
      this.query(countQuery, params),
      this.query(dataQuery, [...params, limit, offset])
    ]);

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].total),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countResult.rows[0].total / limit)
    };
  }

  async getSettings() {
    const query = 'SELECT key, value, data_type, description FROM system_settings ORDER BY key';
    const result = await this.query(query);
    
    const settings = {};
    result.rows.forEach(row => {
      let value = row.value;
      
      switch (row.data_type) {
        case 'number':
          value = parseFloat(value);
          break;
        case 'boolean':
          value = value === 'true';
          break;
        case 'json':
          try {
            value = JSON.parse(value);
          } catch (error) {
            logger.error(`خطأ في تحليل JSON للإعداد ${row.key}:`, error);
          }
          break;
      }
      
      settings[row.key] = value;
    });
    
    return settings;
  }

  async setSetting(key, value, data_type = 'string', description = '') {
    const query = `
      INSERT INTO system_settings (key, value, data_type, description, updated_at)
      VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value,
          data_type = EXCLUDED.data_type,
          description = EXCLUDED.description,
          updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `;

    const result = await this.query(query, [key, value, data_type, description]);
    return result.rows[0];
  }
}

module.exports = new DatabaseService();