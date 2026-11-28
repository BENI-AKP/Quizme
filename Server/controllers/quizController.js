const { GoogleGenAI } = require('@google/genai');
const pool = require('../config/db');
const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require('docx');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const GEMINI_MODEL = 'gemini-3.5-flash';

const ALLOWED_TYPES = ['mcq', 'theory', 'truefalse', 'fillblank', 'mixed'];

const TYPE_INSTRUCTIONS = {
  mcq: `Generate exactly {COUNT} multiple-choice questions. Every question object must have "type": "mcq", and "options" as an array of exactly 4 objects, each shaped as {"id": "A"|"B"|"C"|"D", "text": "<option text>"} (using each letter exactly once). "correct_answer" must be set to ONLY the letter ("A", "B", "C", or "D") of the correct option — never the option text itself.`,
  theory: `Generate exactly {COUNT} open-ended theory/essay questions. Every question object must have "type": "theory", "options": [] (empty array), and "correct_answer" containing a 2-4 sentence model answer that a grader can compare a student's response against for meaning, not exact wording.`,
  truefalse: `Generate exactly {COUNT} true/false statements based on the material. Every question object must have "type": "truefalse", "options": ["True", "False"], and "correct_answer" set to exactly "True" or "False".`,
  fillblank: `Generate exactly {COUNT} fill-in-the-blank questions. Each "question" string must contain a blank shown as "_____". Every question object must have "type": "fillblank", "options": [] (empty array), and "correct_answer" set to the exact missing word or short phrase.`,
  mixed: `Generate exactly {COUNT} questions using a roughly even mix of these four types: "mcq" (options: an array of exactly 4 objects shaped as {"id": "A"|"B"|"C"|"D", "text": "<option text>"}, correct_answer = ONLY the letter of the correct option), "theory" (options: [], correct_answer = a 2-4 sentence model answer), "truefalse" (options: ["True","False"], correct_answer = "True" or "False"), and "fillblank" (options: [], correct_answer = the missing word/phrase, question text contains "_____"). Every question object must include a "type" field set to one of those four values.`,
};

// Some models wrap JSON in ```json ... ``` code fences despite being
// asked not to. Strip that before JSON.parse.
function cleanJsonText(text) {
  if (!text) return text;
  return text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
}

async function callGemini(requestParams, { timeoutMs = 300000 } = {}) {
  return await Promise.race([
    ai.models.generateContent(requestParams),
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error(`Gemini API did not respond within ${timeoutMs / 1000} seconds.`)),
        timeoutMs
      )
    ),
  ]);
}

/**
 * Generates content with Gemini (single attempt, no retries).
 */
async function generateWithGemini(geminiPrompt, { geminiTimeoutMs = 300000 } = {}) {
  return await callGemini({
    model: GEMINI_MODEL,
    contents: geminiPrompt,
    config: { responseMimeType: 'application/json' }
  }, { timeoutMs: geminiTimeoutMs });
}

/**
 * 1. Generate Quiz using Gemini and save to MySQL
 */
exports.generateQuiz = async (req, res) => {
  const { document_id, num_questions = 10, difficulty = 'medium', question_type = 'mcq' } = req.body;
  const user_id = req.user.id;

  if (!document_id) {
    return res.status(400).json({ message: 'document_id is required.' });
  }

  const requestedCount = parseInt(num_questions, 10);
  const questionCount = Number.isFinite(requestedCount)
    ? Math.min(Math.max(requestedCount, 1), 50)
    : 10;

  const allowedDifficulties = ['easy', 'medium', 'hard'];
  const safeDifficulty = allowedDifficulties.includes(difficulty) ? difficulty : 'medium';

  const safeType = ALLOWED_TYPES.includes(question_type) ? question_type : 'mcq';

  try {
    const [docs] = await pool.query(
      'SELECT id, extracted_text FROM documents WHERE id = ? AND user_id = ?',
      [document_id, user_id]
    );

    if (docs.length === 0) {
      return res.status(404).json({ message: 'Document not found.' });
    }

    const textContent = docs[0].extracted_text;
    const quizTitle = `Quiz for Document #${document_id}`;

    if (!textContent || textContent.startsWith('[')) {
      return res.status(400).json({
        message: 'This document does not contain valid text to generate questions.'
      });
    }

    const MAX_SOURCE_CHARS = 30000;
    const truncated = textContent.length > MAX_SOURCE_CHARS;
    const sourceText = textContent.slice(0, MAX_SOURCE_CHARS);

    const typeInstruction = TYPE_INSTRUCTIONS[safeType].replace('{COUNT}', questionCount);

    const prompt = `
    You are an expert educational assessment generator.
    Analyze the text content below and generate questions at a ${safeDifficulty} difficulty level.

    ${typeInstruction}

    Every question object must also include an "explanation" string explaining the correct answer.

    SOURCE TEXT:
    """
    ${sourceText}
    """

    Return ONLY a JSON array of question objects, with no markdown formatting and no other text.
    `;

    const response = await generateWithGemini(prompt, { geminiTimeoutMs: 300000 });
    const quizQuestions = JSON.parse(cleanJsonText(response.text));

    // FIX: the AI output was not validated before saving. If the
    // AI ever returned an empty array, a non-array (some models wrap
    // arrays in an object like {"questions": [...]}), this used to
    // silently create a quiz with 0 real questions — which then produced
    // a nonsensical 0/0 score with no breakdown once someone "took" it.
    // Fail loudly here instead, before anything gets saved.
    if (!Array.isArray(quizQuestions) || quizQuestions.length === 0) {
      console.error('AI returned no usable questions. Raw response:', response.text);
      return res.status(502).json({
        message: 'The AI did not return any usable questions. Please try generating again.'
      });
    }

    const [quizResult] = await pool.query(
      'INSERT INTO quizzes (user_id, document_id, title, total_questions) VALUES (?, ?, ?, ?)',
      [user_id, document_id, quizTitle, quizQuestions.length]
    );

    const quizId = quizResult.insertId;

    for (const q of quizQuestions) {
      const qType = ALLOWED_TYPES.includes(q.type) && q.type !== 'mixed' ? q.type : 'mcq';
      await pool.query(
        'INSERT INTO questions (quiz_id, question_text, options, correct_answer, explanation, question_type) VALUES (?, ?, ?, ?, ?, ?)',
        [
          quizId,
          q.question,
          JSON.stringify(q.options || []),
          q.correct_answer,
          q.explanation,
          qType
        ]
      );
    }

    return res.status(201).json({
      message: 'Quiz generated and saved successfully!',
      quiz_id: quizId,
      document_id: document_id,
      total_questions: quizQuestions.length,
      truncated,
      questions: quizQuestions
    });

  } catch (error) {
    console.error('Quiz Generation & Save Error:', error);
    return res.status(500).json({
      message: 'Failed to generate and save quiz.',
      error: error.message
    });
  }
};

/**
 * 2. Fetch Quiz by ID (without answers)
 */
exports.getQuizById = async (req, res) => {
  const { id } = req.params;
  const user_id = req.user.id;

  try {
    const [quizzes] = await pool.query(
      'SELECT id, title, total_questions FROM quizzes WHERE id = ? AND user_id = ?',
      [id, user_id]
    );

    if (quizzes.length === 0) {
      return res.status(404).json({ message: 'Quiz not found.' });
    }

    const [questions] = await pool.query(
      'SELECT id, question_text, options, question_type FROM questions WHERE quiz_id = ?',
      [id]
    );

    const formattedQuestions = questions.map(q => ({
      ...q,
      options: typeof q.options === 'string' ? JSON.parse(q.options) : q.options
    }));

    return res.status(200).json({
      quiz: quizzes[0],
      questions: formattedQuestions
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch quiz.', error: error.message });
  }
};

/**
 * Grades one theory answer, via Gemini.
 */
async function gradeTheoryAnswer(q, submittedAnswer) {
  if (!submittedAnswer || !submittedAnswer.trim()) {
    return {
      question_id: q.id,
      question_text: q.question_text,
      question_type: 'theory',
      submitted_answer: 'Not answered',
      correct_answer: q.correct_answer,
      is_correct: false,
      points_earned: 0,
      explanation: q.explanation
    };
  }

  const gradingPrompt = `
  You are grading a student's short-answer response against a model answer.

  QUESTION: ${q.question_text}
  MODEL ANSWER: ${q.correct_answer}
  STUDENT ANSWER: ${submittedAnswer}

  Score the student's answer from 0 to 100 based on how well it captures the
  key ideas in the model answer — judge meaning, not exact wording.
  Return ONLY this JSON shape, no markdown formatting and no other text:
  { "score": <integer 0-100>, "feedback": "<one or two sentence explanation of the score>" }
  `;

  try {
    const response = await generateWithGemini(gradingPrompt, { geminiTimeoutMs: 300000 });
    const result = JSON.parse(cleanJsonText(response.text));
    const score = Math.max(0, Math.min(100, Number(result.score) || 0));

    return {
      question_id: q.id,
      question_text: q.question_text,
      question_type: 'theory',
      submitted_answer: submittedAnswer,
      correct_answer: q.correct_answer,
      is_correct: score >= 70,
      points_earned: score / 100,
      score_percent: score,
      explanation: result.feedback || q.explanation
    };
  } catch (err) {
    console.error('Theory grading failed for question', q.id, err.message);
    return {
      question_id: q.id,
      question_text: q.question_text,
      question_type: 'theory',
      submitted_answer: submittedAnswer,
      correct_answer: q.correct_answer,
      is_correct: false,
      points_earned: 0,
      explanation: `AI grading failed for this answer, so it was scored 0 — this does not necessarily mean the answer was wrong. (${err.message})`
    };
  }
}

/**
 * 3. Submit Answers, Grade Quiz (type-aware), and Save Attempt to MySQL
 */
exports.submitQuiz = async (req, res) => {
  const { quiz_id, user_answers } = req.body;
  const user_id = req.user.id;

  if (!quiz_id || !user_answers) {
    return res.status(400).json({ message: 'quiz_id and user_answers are required.' });
  }

  try {
    const [questions] = await pool.query(
      'SELECT id, question_text, options, correct_answer, explanation, question_type FROM questions WHERE quiz_id = ?',
      [quiz_id]
    );

    if (questions.length === 0) {
      return res.status(404).json({ message: 'Quiz questions not found.' });
    }

    const normalize = (s) => (s || '').toString().trim().toLowerCase();

    const gradingPromises = questions.map(async (q) => {
      const submittedAnswer = user_answers[q.id] || '';

      if (q.question_type === 'theory') {
        return gradeTheoryAnswer(q, submittedAnswer);
      }

      const isCorrect = normalize(submittedAnswer) === normalize(q.correct_answer);

      let correctAnswerDisplay = q.correct_answer;
      let submittedAnswerDisplay = submittedAnswer || 'Not answered';
      if (q.question_type === 'mcq') {
        const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
        const isObjectOptions = Array.isArray(opts) && opts.length > 0 && typeof opts[0] === 'object';
        if (isObjectOptions) {
          const correctOpt = opts.find((o) => o.id === q.correct_answer);
          if (correctOpt) correctAnswerDisplay = `${correctOpt.id}: ${correctOpt.text}`;
          const submittedOpt = opts.find((o) => o.id === submittedAnswer);
          if (submittedOpt) submittedAnswerDisplay = `${submittedOpt.id}: ${submittedOpt.text}`;
        }
      }

      return {
        question_id: q.id,
        question_text: q.question_text,
        question_type: q.question_type,
        submitted_answer: submittedAnswerDisplay,
        correct_answer: correctAnswerDisplay,
        is_correct: isCorrect,
        points_earned: isCorrect ? 1 : 0,
        explanation: q.explanation
      };
    });

    const breakdown = await Promise.all(gradingPromises);
    const totalPoints = breakdown.reduce((sum, item) => sum + item.points_earned, 0);
    const percentageVal = Math.round((totalPoints / questions.length) * 100);
    const percentageStr = `${percentageVal}%`;

    await pool.query(
      'INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, percentage) VALUES (?, ?, ?, ?, ?)',
      [user_id, quiz_id, Math.round(totalPoints * 100) / 100, questions.length, percentageStr]
    );

    return res.status(200).json({
      message: 'Quiz evaluated successfully!',
      score: Math.round(totalPoints * 100) / 100,
      total_questions: questions.length,
      percentage: percentageStr,
      breakdown
    });
  } catch (error) {
    console.error('Quiz Submit Error:', error);
    return res.status(500).json({ message: 'Failed to grade quiz.', error: error.message });
  }
};

/**
 * 4. Fetch the logged-in user's past quiz attempts
 */
exports.getMyHistory = async (req, res) => {
  const user_id = req.user.id;

  try {
    const [attempts] = await pool.query(
      `SELECT qa.id AS attempt_id, qa.quiz_id, qa.score, qa.total_questions, qa.percentage,
              qz.title, d.file_name
       FROM quiz_attempts qa
       JOIN quizzes qz ON qa.quiz_id = qz.id
       LEFT JOIN documents d ON qz.document_id = d.id
       WHERE qa.user_id = ?
       ORDER BY qa.id DESC`,
      [user_id]
    );

    return res.status(200).json({ attempts });
  } catch (error) {
    console.error('Fetch History Error:', error);
    return res.status(500).json({ message: 'Failed to fetch quiz history.', error: error.message });
  }
};

/**
 * 5. Export a quiz's questions, correct answers, and explanations as a
 * downloadable .txt or .docx file. Scoped to the requesting user's own
 * quizzes only.
 */
exports.exportQuiz = async (req, res) => {
  const { id } = req.params;
  const format = (req.query.format || 'txt').toLowerCase();
  const user_id = req.user.id;

  if (!['txt', 'docx'].includes(format)) {
    return res.status(400).json({ message: 'format must be "txt" or "docx".' });
  }

  try {
    const [quizzes] = await pool.query(
      'SELECT id, title FROM quizzes WHERE id = ? AND user_id = ?',
      [id, user_id]
    );
    if (quizzes.length === 0) {
      return res.status(404).json({ message: 'Quiz not found.' });
    }
    const quiz = quizzes[0];

    const [questions] = await pool.query(
      'SELECT question_text, options, correct_answer, explanation, question_type FROM questions WHERE quiz_id = ?',
      [id]
    );

    const resolved = questions.map((q, idx) => {
      const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
      let optionLines = [];
      let correctDisplay = q.correct_answer;

      if (q.question_type === 'mcq' && Array.isArray(opts) && opts.length > 0 && typeof opts[0] === 'object') {
        optionLines = opts.map((o) => `   ${o.id}: ${o.text}`);
        const correctOpt = opts.find((o) => o.id === q.correct_answer);
        if (correctOpt) correctDisplay = `${correctOpt.id}: ${correctOpt.text}`;
      } else if (q.question_type === 'truefalse' && Array.isArray(opts)) {
        optionLines = opts.map((o) => `   ${o}`);
      }

      const typeLabel = {
        mcq: 'Multiple Choice', theory: 'Theory / Essay',
        truefalse: 'True / False', fillblank: 'Fill in the Blank',
      }[q.question_type] || 'Question';

      return {
        index: idx + 1,
        typeLabel,
        questionText: q.question_text,
        optionLines,
        correctDisplay,
        explanation: q.explanation,
      };
    });

    const safeTitle = (quiz.title || `quiz-${id}`).replace(/[^a-z0-9]+/gi, '_');

    if (format === 'txt') {
      let body = `${quiz.title}\nExported from EduQuiz AI\n${'='.repeat(40)}\n\n`;
      resolved.forEach((r) => {
        body += `${r.index}. [${r.typeLabel}] ${r.questionText}\n`;
        r.optionLines.forEach((line) => { body += `${line}\n`; });
        body += `   Correct Answer: ${r.correctDisplay}\n`;
        if (r.explanation) body += `   Explanation: ${r.explanation}\n`;
        body += `\n`;
      });

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.txt"`);
      return res.status(200).send(body);
    }

    const children = [
      new Paragraph({ text: quiz.title, heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ text: 'Exported from EduQuiz AI', spacing: { after: 300 } }),
    ];

    resolved.forEach((r) => {
      children.push(new Paragraph({
        spacing: { before: 300 },
        children: [new TextRun({ text: `${r.index}. [${r.typeLabel}] ${r.questionText}`, bold: true })],
      }));
      r.optionLines.forEach((line) => {
        children.push(new Paragraph({ text: line.trim() }));
      });
      children.push(new Paragraph({
        children: [new TextRun({ text: `Correct Answer: ${r.correctDisplay}`, bold: true })],
      }));
      if (r.explanation) {
        children.push(new Paragraph({ text: `Explanation: ${r.explanation}` }));
      }
    });

    const doc = new Document({ sections: [{ children }] });
    const buffer = await Packer.toBuffer(doc);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.docx"`);
    return res.status(200).send(buffer);

  } catch (error) {
    console.error('Quiz Export Error:', error);
    return res.status(500).json({ message: 'Failed to export quiz.', error: error.message });
  }
};