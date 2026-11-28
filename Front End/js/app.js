document.addEventListener("DOMContentLoaded", () => {
  // Mobile Navigation Toggle
  const mobileToggle = document.getElementById("mobileToggle");
  const navMenu = document.getElementById("navMenu");

  if (mobileToggle && navMenu) {
    mobileToggle.addEventListener("click", () => {
      navMenu.classList.toggle("open");
    });
  }

  // Session Check Stub: Redirect "Get Started" if already logged in
  const userToken = localStorage.getItem("user_token");
  const heroCta = document.querySelector(".btn-hero");

  if (userToken && heroCta) {
    heroCta.setAttribute("href", "dashboard.html");
    heroCta.textContent = "Go to Dashboard →";
  }
});