document.addEventListener("DOMContentLoaded", () => {
  const userToken = localStorage.getItem("token") || localStorage.getItem("user_token");
  const userName = localStorage.getItem("user_name");

  if (!userToken) {
    window.location.href = "login.html";
    return;
  }

  const userNameElement = document.getElementById("userName");
  if (userNameElement && userName) {
    userNameElement.textContent = userName.charAt(0).toUpperCase() + userName.slice(1);
  }

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("token");
      localStorage.removeItem("user_token");
      localStorage.removeItem("user_name");
      localStorage.removeItem("user_role");
      localStorage.removeItem("currentDocumentId");
      sessionStorage.removeItem("quiz_result");
      window.location.href = "login.html";
    });
  }

  loadDashboardData(userToken);
});

// FIX: "Recent Assessment" and "Your Overview" used to be hardcoded
// (CSC 401, 88%, 12 quizzes completed, 7 documents...) regardless of the
// logged-in account. This replaces every one of those numbers with real
// data pulled from the backend.
async function loadDashboardData(token) {
  const headers = { Authorization: `Bearer ${token}` };

  const recentQuizBox = document.getElementById('recentQuizBox');
  const statQuizzesCompleted = document.getElementById('statQuizzesCompleted');
  const statAverageScore = document.getElementById('statAverageScore');
  const statHighestScore = document.getElementById('statHighestScore');
  const statFilesUploaded = document.getElementById('statFilesUploaded');

  // ---- Quiz history (reuses the same endpoint the History page uses) ----
  try {
    const response = await fetch('https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/history/mine', { headers });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Failed to load quiz history.');
    }

    const attempts = data.attempts || [];

    if (attempts.length === 0) {
      // Honest empty state instead of fake numbers.
      if (recentQuizBox) {
        recentQuizBox.innerHTML = `
          <p class="muted">You haven't completed any assessments yet.</p>
          <a href="generate-quiz.html" class="btn btn-primary btn-block" style="margin-top:12px;">Generate Your First Quiz</a>
        `;
      }
      if (statQuizzesCompleted) statQuizzesCompleted.textContent = '0';
      if (statAverageScore) statAverageScore.textContent = '—';
      if (statHighestScore) statHighestScore.textContent = '—';
    } else {
      // attempts is ordered most-recent-first (ORDER BY qa.id DESC), so
      // the first entry is the most recent assessment.
      const mostRecent = attempts[0];
      const percentValues = attempts.map((a) => parseInt(a.percentage, 10) || 0);
      const average = Math.round(percentValues.reduce((sum, p) => sum + p, 0) / percentValues.length);
      const highest = Math.max(...percentValues);
      const recentPercent = parseInt(mostRecent.percentage, 10) || 0;

      if (recentQuizBox) {
        recentQuizBox.innerHTML = `
          <div class="quiz-info-header">
            <span class="course-code">${mostRecent.file_name || 'Document'}</span>
           
          </div>
          <div class="score-summary">
            <div class="score-circle">
              <span class="score-number">${mostRecent.percentage}</span>
            </div>
            <div class="score-details">
              <p><strong>Score:</strong> ${mostRecent.score} / ${mostRecent.total_questions}</p>
              <p class="${recentPercent >= 60 ? 'status-pass' : 'status-fail'}">Status: ${recentPercent >= 60 ? 'Passed' : 'Needs Review'}</p>
            </div>
          </div>
          <a href="history.html" class="btn btn-outline btn-block">Review Detailed Feedback</a>
        `;
      }

      if (statQuizzesCompleted) statQuizzesCompleted.textContent = attempts.length;
      if (statAverageScore) statAverageScore.textContent = `${average}%`;
      if (statHighestScore) statHighestScore.textContent = `${highest}%`;
    }
  } catch (error) {
    console.error('Dashboard history error:', error);
    if (recentQuizBox) {
      recentQuizBox.innerHTML = `<p class="muted">Could not load your recent assessment.</p>`;
    }
  }

  // ---- Document count ----
  try {
    const response = await fetch('https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/documents/count', { headers });
    const data = await response.json();

    if (response.ok && statFilesUploaded) {
      statFilesUploaded.textContent = `${data.count} Document${data.count === 1 ? '' : 's'}`;
    }
  } catch (error) {
    console.error('Dashboard document count error:', error);
    if (statFilesUploaded) statFilesUploaded.textContent = '—';
  }
}