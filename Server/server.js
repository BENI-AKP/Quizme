const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const documentRoutes = require('./routes/documentRoutes'); // 1. Import document routes

const app = express();

app.use(cors());
app.use(express.json());

// Attach Routes
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes); // 2. Attach document endpoint

const PORT = process.env.PORT || 5000;

pool.getConnection()
  .then(connection => {
    console.log('✅ MySQL Database connected successfully!');
    connection.release();

    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  })
  .catch(err => {
    console.error('❌ Database connection failed:', err.message);
  });


  // Add with your existing route imports
const quizRoutes = require('./routes/quizRoutes');

// Add with your existing app.use statements
app.use('/api/quiz', quizRoutes);