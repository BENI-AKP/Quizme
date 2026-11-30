const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const documentRoutes = require('./routes/documentRoutes'); // 1. Import document routes
const quizRoutes = require('./routes/quizRoutes');

const app = express();

// The uploads folder is not stored on GitHub, so create it on startup
// if it does not exist (needed on Render, where it starts out missing).
fs.mkdirSync(path.join(__dirname, 'uploads'), { recursive: true });

app.use(cors());
app.use(express.json());

// Simple check so opening the backend link shows that it is running
app.get('/', (req, res) => {
  res.send('EduQuiz AI backend is running.');
});

// Attach Routes
app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes); // 2. Attach document endpoint
app.use('/api/quiz', quizRoutes);

const PORT = process.env.PORT || 5000;

pool.getConnection()
  .then(connection => {
    console.log('✅ MySQL Database connected successfully!');
    connection.release();

    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error('❌ Database connection failed:', err.message);
  });