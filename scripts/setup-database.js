const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');
require('dotenv').config();

async function setupDatabase() {
  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
  });

  try {
    console.log(' بدء إعداد قاعدة البيانات...');

    await pool.query('SELECT NOW()');
    console.log(' تم الاتصال بقاعدة البيانات');

    const dbName = process.env.DB_NAME || 'realestate_automation';
    
    const checkDb = await pool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName]
    );

    if (checkDb.rowCount === 0) {
      console.log(` إنشاء قاعدة البيانات: ${dbName}`);
      await pool.query(`CREATE DATABASE ${dbName}`);
      console.log(' تم إنشاء قاعدة البيانات');
    } else {
      console.log(` قاعدة البيانات موجودة: ${dbName}`);
    }

    await pool.end();

    const dbPool = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 5432,
      database: dbName,
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
    });

    console.log(' قراءة مخطط قاعدة البيانات...');
    const schemaPath = path.join(__dirname, '..', 'database', 'schema-with-permissions.sql');
    const schema = await fs.readFile(schemaPath, 'utf8');

    console.log(' تطبيق مخطط قاعدة البيانات...');
    await dbPool.query(schema);
    console.log(' تم تطبيق مخطط قاعدة البيانات');

    const checkTables = await dbPool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);

    console.log(' الجداول المنشأة:');
    checkTables.rows.forEach(row => {
      console.log(`   • ${row.table_name}`);
    });

    await dbPool.end();
    console.log(' تم إعداد قاعدة البيانات بنجاح!');

  } catch (error) {
    console.error(' خطأ في إعداد قاعدة البيانات:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  setupDatabase();
}

module.exports = setupDatabase;