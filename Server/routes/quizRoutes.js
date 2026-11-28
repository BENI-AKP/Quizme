const express = require('express');
const router = express.Router();
const quizController = require('../controllers/quizController');
const authMiddleware = require('../middleware/authMiddleware');

// All quiz routes require a logged-in user — previously these were
// completely unauthenticated, so any caller could generate quizzes
// (burning API quota) and every record was silently saved as user_id=1.

// POST /api/quiz/generate
router.post('/generate', authMiddleware, quizController.generateQuiz);

// GET /api/quiz/history/mine  (must come before /:id so it isn't swallowed by it)
router.get('/history/mine', authMiddleware, quizController.getMyHistory);
router.get('/:id/export', authMiddleware, quizController.exportQuiz);

// GET /api/quiz/:id
router.get('/:id', authMiddleware, quizController.getQuizById);

// POST /api/quiz/submit
router.post('/submit', authMiddleware, quizController.submitQuiz);

module.exports = router;