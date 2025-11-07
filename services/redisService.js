const Redis = require('ioredis');
const logger = require('../utils/logger');

class RedisService {
  constructor() {
    this.client = null;
    this.isConnected = false;
  }

  initialize() {
    try {
      this.client = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT) || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        db: parseInt(process.env.REDIS_DB) || 0,
        retryDelayOnFailover: 100,
        enableReadyCheck: false,
        maxRetriesPerRequest: 3,
        connectTimeout: 10000,
        commandTimeout: 5000
      });

      this.client.on('connect', () => {
        logger.info('تم الاتصال بـ Redis');
      });

      this.client.on('ready', () => {
        this.isConnected = true;
        logger.info('Redis جاهز للاستخدام');
      });

      this.client.on('error', (error) => {
        this.isConnected = false;
        logger.error('خطأ في Redis:', error);
      });

      this.client.on('close', () => {
        this.isConnected = false;
        logger.warn('تم قطع الاتصال مع Redis');
      });

      this.client.on('reconnecting', () => {
        logger.info('إعادة الاتصال مع Redis...');
      });

      return this.testConnection();
    } catch (error) {
      logger.error('فشل في تهيئة Redis:', error);
      throw error;
    }
  }

  async testConnection() {
    try {
      const result = await this.client.ping();
      this.isConnected = true;
      logger.info('تم اختبار الاتصال مع Redis بنجاح:', result);
      return true;
    } catch (error) {
      this.isConnected = false;
      logger.error('فشل في اختبار الاتصال مع Redis:', error);
      return false;
    }
  }

  async set(key, value, expiration = null) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedValue = JSON.stringify(value);
      
      if (expiration) {
        await this.client.setex(key, expiration, serializedValue);
      } else {
        await this.client.set(key, serializedValue);
      }
      
      return true;
    } catch (error) {
      logger.error(`خطأ في حفظ البيانات في Redis (${key}):`, error);
      return false;
    }
  }

  async get(key) {
    if (!this.isConnected) {
      return null;
    }

    try {
      const value = await this.client.get(key);
      
      if (value === null) {
        return null;
      }
      
      return JSON.parse(value);
    } catch (error) {
      logger.error(`خطأ في جلب البيانات من Redis (${key}):`, error);
      return null;
    }
  }

  async del(key) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const result = await this.client.del(key);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في حذف البيانات من Redis (${key}):`, error);
      return false;
    }
  }

  async exists(key) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (error) {
      logger.error(`خطأ في فحص وجود البيانات في Redis (${key}):`, error);
      return false;
    }
  }

  async expire(key, seconds) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const result = await this.client.expire(key, seconds);
      return result === 1;
    } catch (error) {
      logger.error(`خطأ في تعيين انتهاء الصلاحية في Redis (${key}):`, error);
      return false;
    }
  }

  async ttl(key) {
    if (!this.isConnected) {
      return -1;
    }

    try {
      const result = await this.client.ttl(key);
      return result;
    } catch (error) {
      logger.error(`خطأ في فحص مدة انتهاء الصلاحية في Redis (${key}):`, error);
      return -1;
    }
  }

  async increment(key, amount = 1) {
    if (!this.isConnected) {
      return null;
    }

    try {
      const result = await this.client.incrby(key, amount);
      return result;
    } catch (error) {
      logger.error(`خطأ في زيادة القيمة في Redis (${key}):`, error);
      return null;
    }
  }

  async cacheGetOrSet(key, callback, expiration = 300) {
    if (!this.isConnected) {
      return await callback();
    }

    try {
      const cached = await this.get(key);
      
      if (cached !== null) {
        return cached;
      }

      const fresh = await callback();
      
      if (fresh !== null && fresh !== undefined) {
        await this.set(key, fresh, expiration);
      }
      
      return fresh;
    } catch (error) {
      logger.error(`خطأ في cacheGetOrSet للـ Redis (${key}):`, error);
      return await callback();
    }
  }

  async setHash(key, field, value) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedValue = JSON.stringify(value);
      const result = await this.client.hset(key, field, serializedValue);
      return result >= 0;
    } catch (error) {
      logger.error(`خطأ في حفظ Hash في Redis (${key}:${field}):`, error);
      return false;
    }
  }

  async getHash(key, field) {
    if (!this.isConnected) {
      return null;
    }

    try {
      const value = await this.client.hget(key, field);
      
      if (value === null) {
        return null;
      }
      
      return JSON.parse(value);
    } catch (error) {
      logger.error(`خطأ في جلب Hash من Redis (${key}:${field}):`, error);
      return null;
    }
  }

  async getAllHash(key) {
    if (!this.isConnected) {
      return {};
    }

    try {
      const hash = await this.client.hgetall(key);
      const result = {};
      
      for (const [field, value] of Object.entries(hash)) {
        try {
          result[field] = JSON.parse(value);
        } catch (error) {
          result[field] = value;
        }
      }
      
      return result;
    } catch (error) {
      logger.error(`خطأ في جلب جميع Hash من Redis (${key}):`, error);
      return {};
    }
  }

  async delHashField(key, field) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const result = await this.client.hdel(key, field);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في حذف Hash field من Redis (${key}:${field}):`, error);
      return false;
    }
  }

  async addToSet(key, member) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedMember = JSON.stringify(member);
      const result = await this.client.sadd(key, serializedMember);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في إضافة成员 إلى Set في Redis (${key}):`, error);
      return false;
    }
  }

  async getSetMembers(key) {
    if (!this.isConnected) {
      return [];
    }

    try {
      const members = await this.client.smembers(key);
      return members.map(member => {
        try {
          return JSON.parse(member);
        } catch (error) {
          return member;
        }
      });
    } catch (error) {
      logger.error(`خطأ في جلب members من Set في Redis (${key}):`, error);
      return [];
    }
  }

  async isSetMember(key, member) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedMember = JSON.stringify(member);
      const result = await this.client.sismember(key, serializedMember);
      return result === 1;
    } catch (error) {
      logger.error(`خطأ في فحص member في Set في Redis (${key}):`, error);
      return false;
    }
  }

  async removeFromSet(key, member) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedMember = JSON.stringify(member);
      const result = await this.client.srem(key, serializedMember);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في حذف member من Set في Redis (${key}):`, error);
      return false;
    }
  }

  async addToList(key, value, direction = 'right') {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedValue = JSON.stringify(value);
      const method = direction === 'left' ? 'lpush' : 'rpush';
      const result = await this.client[method](key, serializedValue);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في إضافة قيمة إلى List في Redis (${key}):`, error);
      return false;
    }
  }

  async getList(key, start = 0, stop = -1) {
    if (!this.isConnected) {
      return [];
    }

    try {
      const values = await this.client.lrange(key, start, stop);
      return values.map(value => {
        try {
          return JSON.parse(value);
        } catch (error) {
          return value;
        }
      });
    } catch (error) {
      logger.error(`خطأ في جلب List من Redis (${key}):`, error);
      return [];
    }
  }

  async getListLength(key) {
    if (!this.isConnected) {
      return 0;
    }

    try {
      const length = await this.client.llen(key);
      return length;
    } catch (error) {
      logger.error(`خطأ في جلب طول List من Redis (${key}):`, error);
      return 0;
    }
  }

  async removeFromList(key, value, count = 1) {
    if (!this.isConnected) {
      return false;
    }

    try {
      const serializedValue = JSON.stringify(value);
      const result = await this.client.lrem(key, count, serializedValue);
      return result > 0;
    } catch (error) {
      logger.error(`خطأ في حذف قيمة من List في Redis (${key}):`, error);
      return false;
    }
  }

  async clear() {
    if (!this.isConnected) {
      return false;
    }

    try {
      await this.client.flushall();
      return true;
    } catch (error) {
      logger.error('خطأ في مسح جميع البيانات من Redis:', error);
      return false;
    }
  }

  async getKeys(pattern = '*') {
    if (!this.isConnected) {
      return [];
    }

    try {
      const keys = await this.client.keys(pattern);
      return keys;
    } catch (error) {
      logger.error(`خطأ في جلب المفاتيح من Redis (${pattern}):`, error);
      return [];
    }
  }

  async getInfo() {
    if (!this.isConnected) {
      return null;
    }

    try {
      const info = await this.client.info();
      return info;
    } catch (error) {
      logger.error('خطأ في جلب معلومات Redis:', error);
      return null;
    }
  }

  close() {
    if (this.client) {
      this.client.disconnect();
      this.isConnected = false;
      logger.info('تم إغلاق الاتصال مع Redis');
    }
  }
}

module.exports = new RedisService();