const mysql = require('mysql2/promise');
require('dotenv').config();

// Create a connection pool to manage database queries efficiently
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // TiDB Cloud requires a secure (SSL) connection. Set DB_SSL=true on Render.
  // Locally (XAMPP) leave DB_SSL unset and it connects without SSL as before.
  ssl: process.env.DB_SSL === 'true'
    ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
    : undefined,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

module.exports = pool;