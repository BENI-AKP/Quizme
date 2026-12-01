document.addEventListener('DOMContentLoaded', () => {
  // 1. Retrieve the document ID saved during upload
  const documentId = localStorage.getItem('currentDocumentId');
  const generateBtn = document.getElementById('generateBtn');

  if (!documentId) {
    alert('No document selected. Please upload a study material first.');
    window.location.href = 'upload.html';
    return;
  }

  // Live-update the slider labels as they're dragged.
  const questionCountInput = document.getElementById('questionCount');
  const countDisplay = document.getElementById('countDisplay');
  if (questionCountInput && countDisplay) {
    const updateCountDisplay = () => {
      countDisplay.textContent = `${questionCountInput.value} Questions`;
    };
    questionCountInput.addEventListener('input', updateCountDisplay);
    updateCountDisplay();
  }

  const timeLimitInput = document.getElementById('timeLimit');
  const timeLimitDisplay = document.getElementById('timeLimitDisplay');
  if (timeLimitInput && timeLimitDisplay) {
    const updateTimeDisplay = () => {
      timeLimitDisplay.textContent = `${timeLimitInput.value} minutes`;
    };
    timeLimitInput.addEventListener('input', updateTimeDisplay);
    updateTimeDisplay();
  }

  if (generateBtn) {
    generateBtn.addEventListener('click', async (e) => {
      e.preventDefault();

      const numQuestions = questionCountInput ? questionCountInput.value : 10;
      const difficulty = document.getElementById('difficulty')
        ? document.getElementById('difficulty').value
        : 'medium';
      const timeLimitMinutes = timeLimitInput ? timeLimitInput.value : 15;

      // FIX: the question-type radio buttons (MCQ / Theory / True-False /
      // Fill-in-blank / Mixed) were never actually read before — every
      // quiz silently generated MCQ only, regardless of what was selected
      // on screen.
      const questionTypeInput = document.querySelector('input[name="questionType"]:checked');
      const questionType = questionTypeInput ? questionTypeInput.value : 'mcq';

      generateBtn.disabled = true;
      generateBtn.textContent = 'Generating Quiz with AI...';

      try {
        const token = localStorage.getItem('token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const response = await fetch('https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/quiz/generate', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({
            document_id: parseInt(documentId),
            num_questions: parseInt(numQuestions),
            difficulty: difficulty,
            question_type: questionType
          })
        });

        const data = await response.json();

        if (response.ok) {
          // take-quiz.js reads this to size the countdown timer — there
          // was previously no way to configure it at all (hardcoded to
          // 600 seconds regardless of quiz length).
          sessionStorage.setItem('quiz_time_limit_minutes', timeLimitMinutes);

          window.location.href = `take-quiz.html?id=${data.quiz_id}`;
        } else {
          alert(data.message || 'Failed to generate quiz.');
        }
      } catch (error) {
        console.error('Generation Error:', error);
        alert('Server error connecting to backend.');
      } finally {
        generateBtn.disabled = false;
        generateBtn.textContent = 'Generate Quiz';
      }
    });
  }
});