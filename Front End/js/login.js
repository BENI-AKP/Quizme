document.addEventListener("DOMContentLoaded", () => {
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const authAlert = document.getElementById("authAlert");

  const API_BASE_URL = "https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api";

  function showAlert(message, type = "error") {
    authAlert.textContent = message;
    authAlert.className = `auth-alert ${type}`;
    authAlert.classList.remove("hidden");
  }

  function clearAlert() {
    authAlert.textContent = "";
    authAlert.className = "auth-alert hidden";
  }

  // Handle Login Form Submission
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAlert();

      const username = document.getElementById("username").value.trim();
      const password = document.getElementById("password").value.trim();

      if (!username || !password) {
        showAlert("Please enter both username and password.");
        return;
      }

      const submitBtn = document.getElementById("loginBtn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";

      try {
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (response.ok) {
          // Clear any previous account's data so it can never linger
          localStorage.clear();

          // Store both token keys to satisfy upload and dashboard auth guards
          localStorage.setItem("token", data.token);
          localStorage.setItem("user_token", data.token);
          
          if (data.user) {
            localStorage.setItem("user_name", data.user.name || "Student");
            localStorage.setItem("user_role", "student");
          }

          showAlert("Login successful! Redirecting...", "success");

          // Redirect directly to dashboard.html
          setTimeout(() => {
            window.location.href = "dashboard.html";
          }, 1000);
        } else {
          showAlert(data.message || "Invalid username or password.");
        }
      } catch (err) {
        showAlert("Cannot connect to backend server. Ensure node server.js is running.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
      }
    });
  }

  // Handle Register Form Submission
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAlert();

      const fullName = document.getElementById("fullName").value.trim();
      const username = document.getElementById("username").value.trim();
      const password = document.getElementById("password").value;
      const confirmPassword = document.getElementById("confirmPassword").value;

      if (!fullName || !username || !password || !confirmPassword) {
        showAlert("All fields are required.");
        return;
      }

      if (password !== confirmPassword) {
        showAlert("Passwords do not match.");
        return;
      }

      if (password.length < 6) {
        showAlert("Password must be at least 6 characters long.");
        return;
      }

      const submitBtn = document.getElementById("registerBtn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";

      try {
        const response = await fetch(`${API_BASE_URL}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ full_name: fullName, username, password })
        });

        const data = await response.json();

        if (response.ok) {
          showAlert("Registration successful! Redirecting to login...", "success");
          setTimeout(() => { window.location.href = "login.html"; }, 1500);
        } else {
          showAlert(data.message || "Failed to create account.");
        }
      } catch (err) {
        showAlert("Cannot connect to backend server. Ensure node server.js is running.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Account";
      }
    });
  }
});