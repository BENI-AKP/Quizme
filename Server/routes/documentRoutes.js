const express = require('express');
const router = express.Router();
const documentController = require('../controllers/documentController');
const authMiddleware = require('../middleware/authMiddleware');

// URL: http://localhost:5000/api/documents/upload (Protected by JWT)
router.post(
  '/upload', 
  authMiddleware, 
  documentController.uploadMiddleware, 
  documentController.uploadDocument
);

// URL: http://localhost:5000/api/documents/count (Protected by JWT)
router.get('/count', authMiddleware, documentController.getMyDocumentCount);

module.exports = router;