const pool = require('../config/db');
const multer = require('multer');
const path = require('path');
const extractText = require('../utils/textExtractor');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();

  // FIX: .ppt and .doc are the legacy pre-2007 Office binary format
  // (OLE2), completely different from .pptx/.docx (which are ZIP
  // archives of XML). officeparser and mammoth can only read the modern
  // ZIP-based formats — there's no good pure-JS library for the old
  // binary ones. Previously these were accepted, silently failed during
  // extraction, and only surfaced as a confusing error later when trying
  // to generate a quiz. Reject them immediately with clear guidance
  // instead.
  if (ext === '.ppt' || ext === '.doc') {
    return cb(new Error(
      `Legacy ${ext} files aren't supported — please open it in PowerPoint/Word, save as ${ext === '.ppt' ? '.pptx' : '.docx'}, and upload that instead.`
    ));
  }

  const allowedTypes = /jpeg|jpg|png|pdf|txt|docx|pptx/;
  const extName = allowedTypes.test(ext);

  if (extName) {
    return cb(null, true);
  } else {
    cb(new Error('File format not supported! Please upload PDF, Word (.docx), PowerPoint (.pptx), Text, or Image files.'));
  }
};

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: fileFilter
}).single('document');

exports.uploadMiddleware = (req, res, next) => {
  upload(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: `Upload error: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ message: err.message });
    }
    next();
  });
};

exports.uploadDocument = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please select a file to upload.' });
    }

    const userId = req.user.id;
    const fileName = req.file.originalname;
    const filePath = req.file.path;

    // Safely attempt text extraction
    // FIX: extractText() had no timeout — if it got stuck (a large or
    // oddly-structured PDF, or OCR taking unusually long), the whole
    // upload request just hung forever with no error and no response,
    // exactly like the earlier Gemini hang. Race it against a timeout so
    // it fails with a clear message instead of hanging silently.
    let extractedText = '';
    const EXTRACTION_TIMEOUT_MS = 60000;
    try {
      extractedText = await Promise.race([
        extractText(filePath),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Text extraction took longer than 60 seconds and was aborted.')),
            EXTRACTION_TIMEOUT_MS
          )
        ),
      ]);
    } catch (extractError) {
      console.warn('Text extraction warning:', extractError.message);
      extractedText = `[File uploaded successfully. Text extraction skipped: ${extractError.message}]`;
    }

    // Cap what actually gets stored in the database. Only the first
    // 30,000 characters are ever used for quiz generation anyway (see
    // MAX_SOURCE_CHARS in quizController.js), so storing unlimited text
    // just risks hitting MySQL's max_allowed_packet limit again the next
    // time someone uploads an even larger file. 200,000 chars leaves
    // comfortable headroom beyond what generation needs.
    const MAX_STORED_CHARS = 200000;
    if (extractedText.length > MAX_STORED_CHARS) {
      extractedText = extractedText.slice(0, MAX_STORED_CHARS) + '\n[...content truncated for storage...]';
    }

    // Insert document record into MySQL database
    const [result] = await pool.query(
      'INSERT INTO documents (user_id, file_name, file_path, extracted_text) VALUES (?, ?, ?, ?)',
      [userId, fileName, filePath, extractedText]
    );

    res.status(201).json({
      message: 'File uploaded and parsed successfully!',
      documentId: result.insertId,
      fileName: fileName,
      characterCount: extractedText.length
    });
  } catch (error) {
    console.error('SERVER UPLOAD ERROR DETAILED:', error);
    // Send back the specific internal error message to pinpoint exact failures
    res.status(500).json({ message: error.message || 'Server error during file upload.' });
  }
};

/**
 * Returns how many documents this user has uploaded — used by the
 * dashboard's "Files Uploaded" stat.
 */
exports.getMyDocumentCount = async (req, res) => {
  const user_id = req.user.id;
  try {
    const [rows] = await pool.query(
      'SELECT COUNT(*) AS count FROM documents WHERE user_id = ?',
      [user_id]
    );
    return res.status(200).json({ count: rows[0].count });
  } catch (error) {
    console.error('Document Count Error:', error);
    return res.status(500).json({ message: 'Failed to fetch document count.', error: error.message });
  }
};