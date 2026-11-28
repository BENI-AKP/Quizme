const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');
const Tesseract = require('tesseract.js');

/**
 * Safely parses raw text across PDF, Word, PowerPoint, TXT, and Image files.
 * @param {string} filePath - Path to file in uploads folder
 * @returns {Promise<string>} Extracted text string
 */
async function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase();

  try {
    // 1. PDF Documents (.pdf)
    if (ext === '.pdf') {
      try {
        // pdf-parse v2 (your package.json pins ^2.4.5) replaced the old
        // "require('pdf-parse') returns a callable function" API with a
        // class. Calling the old way — pdf(dataBuffer) — throws
        // "pdf is not a function", which is exactly the error you saw.
        const { PDFParse } = require('pdf-parse');
        const dataBuffer = fs.readFileSync(filePath);
        const parser = new PDFParse({ data: dataBuffer });
        const result = await parser.getText();
        await parser.destroy();

        if (result && result.text && result.text.trim().length > 0) {
          return result.text.trim();
        }
        return '[PDF uploaded. Document appears to be scanned images.]';
      } catch (pdfErr) {
        console.error('PDF Extraction Notice:', pdfErr.message);
        return `[PDF uploaded. Extractor notice: ${pdfErr.message}]`;
      }
    }

    // 2. Word Documents (.docx, .doc)
    if (ext === '.docx' || ext === '.doc') {
      try {
        const result = await mammoth.extractRawText({ path: filePath });
        if (result && result.value && result.value.trim().length > 0) {
          return result.value.trim();
        }
        return '[Word document uploaded. No readable text found.]';
      } catch (docErr) {
        console.error('Word Extraction Notice:', docErr.message);
        return `[Word document uploaded. Extractor notice: ${docErr.message}]`;
      }
    }

    // 3. PowerPoint Presentations (.pptx, .ppt)
    if (ext === '.pptx' || ext === '.ppt') {
      try {
        // officeparser v7 (your package.json pins ^7.8.0) removed
        // parseOfficeAsync entirely — it now returns a parsed AST object
        // instead of a plain string, and you call .toText() on it. Calling
        // the old parseOfficeAsync() throws "is not a function", which is
        // exactly the error you saw.
        const officeparser = require('officeparser');
        const ast = await officeparser.parseOffice(filePath);
        const text = ast.toText();
        if (text && text.trim().length > 0) {
          return text.trim();
        }
        return '[PowerPoint uploaded. No slide text found.]';
      } catch (pptErr) {
        console.error('PowerPoint Extraction Notice:', pptErr.message);
        return `[PowerPoint uploaded. Extractor notice: ${pptErr.message}]`;
      }
    }

    // 4. Plain Text Files (.txt)
    if (ext === '.txt') {
      return fs.readFileSync(filePath, 'utf-8').trim();
    }

    // 5. Image Files (.png, .jpg, .jpeg) via Tesseract OCR
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      try {
        const { data: { text } } = await Tesseract.recognize(filePath, 'eng');
        return text && text.trim().length > 0 ? text.trim() : '[Image uploaded. No text detected by OCR.]';
      } catch (imgErr) {
        console.error('OCR Extraction Notice:', imgErr.message);
        return `[Image uploaded. OCR notice: ${imgErr.message}]`;
      }
    }

    return `[File uploaded: ${path.basename(filePath)}. Unsupported format for text extraction.]`;
  } catch (error) {
    console.error('General Extractor Error:', error.message);
    return `[File saved. Extractor notice: ${error.message}]`;
  }
}

module.exports = extractText;