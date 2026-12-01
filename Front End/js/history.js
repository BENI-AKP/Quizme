document.addEventListener("DOMContentLoaded", () => {
  const userToken = localStorage.getItem("token") || localStorage.getItem("user_token");
  if (!userToken) {
    window.location.href = "login.html";
    return;
  }

  const latestResultCard = document.getElementById("latestResultCard");
  const finalScorePercent = document.getElementById("finalScorePercent");
  const finalScoreFraction = document.getElementById("finalScoreFraction");
  const resultDocName = document.getElementById("resultDocName");
  const finalScoreCircle = document.getElementById("finalScoreCircle");
  const aiFeedback = document.getElementById("aiFeedback");
  const breakdownList = document.getElementById("breakdownList");
  const historyGrid = document.getElementById("historyGrid");

  // FIX: these two used to run back-to-back with nothing protecting the
  // second call. If renderLatestResult() threw for any reason (a
  // malformed sessionStorage result, an unexpected data shape), the
  // whole script stopped right there — loadHistory() never ran at all,
  // which is why "Loading your quiz history..." could get stuck forever
  // with no export buttons ever appearing. Wrapping each independently
  // means one failing can never block the other.
  try {
    renderLatestResult();
  } catch (err) {
    console.error('renderLatestResult failed:', err);
  }

  loadHistory();

  // ---- Latest result banner (the quiz just taken) ----
  function renderLatestResult() {
    const storedResultText = sessionStorage.getItem("quiz_result");
    if (!storedResultText) return;

    const resultData = JSON.parse(storedResultText);

    latestResultCard.classList.remove("hidden");

    finalScorePercent.textContent = `${resultData.percentage}`;
    finalScoreFraction.textContent = `${resultData.score} / ${resultData.total}`;
    resultDocName.textContent = resultData.doc || "General Assessment";

    const percentValue = parseInt(resultData.percentage, 10) || 0;
    if (percentValue >= 70) {
      finalScoreCircle.style.borderColor = "#16a34a";
      finalScoreCircle.style.color = "#16a34a";
      aiFeedback.textContent = "Excellent work! The AI confirms you have a strong grasp of this document's concepts.";
      aiFeedback.style.backgroundColor = "#ecfdf5";
      aiFeedback.style.color = "#065f46";
      aiFeedback.style.borderLeftColor = "#16a34a";
    } else {
      finalScoreCircle.style.borderColor = "#dc2626";
      finalScoreCircle.style.color = "#dc2626";
      aiFeedback.textContent = "You struggled with some core topics. We recommend re-reading the source material before trying again.";
      aiFeedback.style.backgroundColor = "#fef2f2";
      aiFeedback.style.color = "#991b1b";
      aiFeedback.style.borderLeftColor = "#dc2626";
    }

    if (breakdownList && Array.isArray(resultData.breakdown) && resultData.breakdown.length > 0) {
      breakdownList.innerHTML = "";
      resultData.breakdown.forEach((item, idx) => {
        const row = document.createElement("div");
        row.className = `breakdown-item ${item.is_correct ? "correct" : "incorrect"}`;
        const scoreLine = item.question_type === 'theory' && typeof item.score_percent === 'number'
          ? `<p class="breakdown-status">AI score: ${item.score_percent}%</p>`
          : `<p class="breakdown-status">${item.is_correct ? "✅ Correct" : "❌ Needs review"}</p>`;
        row.innerHTML = `
          <p class="breakdown-question">${idx + 1}. ${item.question_text}</p>
          ${scoreLine}
          ${!item.is_correct && item.question_type !== 'theory' ? `<p class="breakdown-answer">Your answer: ${item.submitted_answer}<br/>Correct answer: ${item.correct_answer}</p>` : ""}
          ${item.question_type === 'theory' ? `<p class="breakdown-answer">Your answer: ${item.submitted_answer}</p>` : ""}
          ${item.explanation ? `<p class="breakdown-explanation">${item.explanation}</p>` : ""}
        `;
        breakdownList.appendChild(row);
      });
    } else if (breakdownList) {
      // NEW: an empty/missing breakdown (e.g. the 0-question quiz bug)
      // now says so explicitly instead of silently showing nothing.
      breakdownList.innerHTML = `<p class="muted">No question breakdown is available for this attempt.</p>`;
    }

    sessionStorage.removeItem("quiz_result");
  }

  // ---- Real past-attempts list ----
  async function loadHistory() {
    if (!historyGrid) return;

    try {
      const headers = {};
      if (userToken) headers['Authorization'] = `Bearer ${userToken}`;

      const response = await fetch("https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/history/mine", {
        headers: headers,
      });
      const data = await response.json();

      if (!response.ok) {
        historyGrid.innerHTML = `<p class="muted">Could not load history: ${data.message || "server error"}.</p>`;
        return;
      }

      if (!data.attempts || data.attempts.length === 0) {
        historyGrid.innerHTML = `<p class="muted">No past attempts yet — take a quiz to see it here.</p>`;
        return;
      }

      historyGrid.innerHTML = "";
      data.attempts.forEach((attempt) => {
        const percentValue = parseInt(attempt.percentage, 10) || 0;
        const card = document.createElement("div");
        card.className = "history-card";
        card.innerHTML = `
          <div class="card-top">
            <span class="subject-badge">${attempt.file_name || "Document"}</span>
          </div>
          
          <p class="source-doc">📄 ${attempt.file_name || "Unknown source"}</p>
          <div class="card-bottom">
            <div class="score-pill ${percentValue >= 60 ? "passed" : "failed"}">Score: ${attempt.percentage}</div>
            <div>
              <button class="btn btn-outline btn-sm export-btn" data-quiz-id="${attempt.quiz_id}" data-format="txt">Export .txt</button>
              <button class="btn btn-outline btn-sm export-btn" data-quiz-id="${attempt.quiz_id}" data-format="docx">Export .docx</button>
            </div>
          </div>
        `;
        historyGrid.appendChild(card);

        card.querySelectorAll('.export-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            downloadQuizExport(btn.dataset.quizId, btn.dataset.format, userToken);
          });
        });
      });
    } catch (error) {
      console.error("History Fetch Error:", error);
      historyGrid.innerHTML = `<p class="muted">Could not connect to the backend server.</p>`;
    }
  }

  async function downloadQuizExport(quizId, format, token) {
    try {
      const response = await fetch(`https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/${quizId}/export?format=${format}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        alert(data.message || 'Could not export this quiz.');
        return;
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `quiz-${quizId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Export error:', error);
      alert('Could not connect to the server to export this quiz.');
    }
  }
});