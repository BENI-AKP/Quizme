document.addEventListener("DOMContentLoaded", () => {
  const urlParams = new URLSearchParams(window.location.search);
  const quizIdParam = urlParams.get("id");

  if (!quizIdParam) {
    alert('No quiz selected. Redirecting to your dashboard.');
    window.location.href = 'dashboard.html';
    return;
  }
  const quizId = quizIdParam;

  let sampleQuestions = [];
  let currentQuestionIndex = 0;
  let userAnswers = {};

  // FIX: this was hardcoded to 600 seconds (10 minutes) no matter how
  // many questions the quiz had, or what the user actually chose on the
  // Generate Quiz page. Now reads the value generate-quiz.js stores.
  const configuredMinutes = parseInt(sessionStorage.getItem('quiz_time_limit_minutes'), 10);
  let timerSeconds = (Number.isFinite(configuredMinutes) && configuredMinutes > 0 ? configuredMinutes : 15) * 60;
  let timerInterval = null;

  const questionTracker = document.getElementById("questionTracker");
  const docBadge = document.getElementById("docBadge");
  const progressFill = document.getElementById("progressFill");
  const questionText = document.getElementById("questionText");
  const optionsContainer = document.getElementById("optionsContainer");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const submitBtn = document.getElementById("submitBtn");
  const timerDisplay = document.getElementById("timerDisplay");

  const config = JSON.parse(sessionStorage.getItem("quiz_config") || "{}");
  if (config.doc && docBadge) {
    docBadge.textContent = config.doc;
  }

  function startTimer() {
    timerInterval = setInterval(() => {
      timerSeconds--;

      const minutes = Math.floor(timerSeconds / 60);
      const seconds = timerSeconds % 60;
      if (timerDisplay) {
        timerDisplay.textContent = `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
      }

      if (timerSeconds <= 0) {
        clearInterval(timerInterval);
        alert("Time is up! Submitting your quiz automatically.");
        finishQuiz();
      }
    }, 1000);
  }

  async function fetchQuizData() {
    try {
      const token = localStorage.getItem('token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch(`https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/${quizId}`, { headers: headers });
      const data = await response.json();

      if (!response.ok) {
        questionText.textContent = data.message || "Failed to load quiz questions.";
        return;
      }

      sampleQuestions = data.questions;
      if (data.quiz && data.quiz.title && docBadge) {
        docBadge.textContent = data.quiz.title;
      }

      if (sampleQuestions.length > 0) {
        loadQuestion();
        startTimer();
      } else {
        questionText.textContent = "No questions found for this quiz.";
      }
    } catch (error) {
      console.error("Fetch Error:", error);
      questionText.textContent = "Error connecting to backend server.";
    }
  }

  // Renders the current question. Branches by question_type: mcq and
  // truefalse both use the existing option-card UI (truefalse's options
  // are just ["True","False"]); fillblank gets a text input; theory gets
  // a textarea.
  function loadQuestion() {
    if (sampleQuestions.length === 0) return;

    const q = sampleQuestions[currentQuestionIndex];
    const qType = q.question_type || 'mcq';

    questionTracker.textContent = `Question ${currentQuestionIndex + 1} of ${sampleQuestions.length}`;
    const progressPercent = ((currentQuestionIndex + 1) / sampleQuestions.length) * 100;
    progressFill.style.width = `${progressPercent}%`;

    const typeLabel = {
      mcq: 'Multiple Choice',
      theory: 'Theory / Essay',
      truefalse: 'True / False',
      fillblank: 'Fill in the Blank',
    }[qType] || 'Question';

    questionText.textContent = `${currentQuestionIndex + 1}. [${typeLabel}] ${q.question_text}`;
    optionsContainer.innerHTML = "";

    if (qType === 'mcq' || qType === 'truefalse') {
      const optionLabels = ["A", "B", "C", "D"];
      q.options.forEach((opt, idx) => {
        // FIX: MCQ options are now stable {id, text} objects (e.g.
        // {id: "A", text: "..."}) instead of plain strings, so grading
        // compares short IDs instead of full option text — a stray
        // punctuation/whitespace difference in the text could no longer
        // silently mark a right answer wrong. Quizzes generated before
        // this change still have plain-string options, so both shapes
        // are handled here.
        const isObjectOption = opt && typeof opt === 'object' && 'id' in opt;
        const displayLabel = isObjectOption ? opt.id : (optionLabels[idx] || (idx + 1));
        const displayText = isObjectOption ? opt.text : opt;
        const answerValue = isObjectOption ? opt.id : opt; // what gets stored/submitted

        const optionCard = document.createElement("div");
        optionCard.className = "option-card";

        if (userAnswers[q.id] === answerValue) {
          optionCard.classList.add("selected");
        }

        optionCard.innerHTML = `
          <span class="option-key">${displayLabel}</span>
          <span class="option-text">${displayText}</span>
        `;

        optionCard.addEventListener("click", () => {
          userAnswers[q.id] = answerValue;
          loadQuestion();
        });

        optionsContainer.appendChild(optionCard);
      });
    } else if (qType === 'fillblank') {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'form-control';
      input.placeholder = 'Type the missing word or phrase';
      input.value = userAnswers[q.id] || '';
      input.addEventListener('input', (e) => {
        userAnswers[q.id] = e.target.value;
      });
      optionsContainer.appendChild(input);
    } else if (qType === 'theory') {
      const textarea = document.createElement('textarea');
      textarea.className = 'form-control';
      textarea.rows = 6;
      textarea.placeholder = 'Write your answer here — this will be graded by AI.';
      textarea.value = userAnswers[q.id] || '';
      textarea.addEventListener('input', (e) => {
        userAnswers[q.id] = e.target.value;
      });
      optionsContainer.appendChild(textarea);
    }

    prevBtn.disabled = currentQuestionIndex === 0;

    if (currentQuestionIndex === sampleQuestions.length - 1) {
      nextBtn.classList.add("hidden");
      submitBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.remove("hidden");
      submitBtn.classList.add("hidden");
    }
  }

  prevBtn.addEventListener("click", () => {
    if (currentQuestionIndex > 0) {
      currentQuestionIndex--;
      loadQuestion();
    }
  });

  nextBtn.addEventListener("click", () => {
    if (currentQuestionIndex < sampleQuestions.length - 1) {
      currentQuestionIndex++;
      loadQuestion();
    }
  });

  async function finishQuiz() {
    clearInterval(timerInterval);

    try {
      const token = localStorage.getItem('token');
      const headers = { "Content-Type": "application/json" };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch("https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/submit", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({
          quiz_id: parseInt(quizId),
          user_answers: userAnswers
        })
      });

      const result = await response.json();

      if (response.ok) {
        sessionStorage.setItem("quiz_result", JSON.stringify({
          score: result.score,
          total: result.total_questions,
          percentage: result.percentage,
          doc: config.doc || "",
          breakdown: result.breakdown
        }));

        window.location.href = "history.html";
      } else {
        alert(result.message || "Failed to submit quiz.");
      }
    } catch (error) {
      console.error("Submission Error:", error);
      alert("Error connecting to backend server during submission.");
    }
  }

  submitBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to submit your answers?")) {
      finishQuiz();
    }
  });

  fetchQuizData();
});