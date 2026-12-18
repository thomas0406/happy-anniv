const revealItems = document.querySelectorAll(".reveal");

const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add("visible");
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.14 });

revealItems.forEach((item) => observer.observe(item));

const heartButton = document.querySelector("#heartButton");
const petals = document.querySelector(".petals");

heartButton.addEventListener("click", () => {
  for (let i = 0; i < 28; i += 1) {
    const petal = document.createElement("span");
    petal.className = "petal";
    petal.textContent = i % 3 === 0 ? "♡" : "❀";
    petal.style.left = `${Math.random() * 100}%`;
    petal.style.fontSize = `${12 + Math.random() * 18}px`;
    petal.style.animationDuration = `${2.6 + Math.random() * 2.4}s`;
    petal.style.setProperty("--drift", `${-120 + Math.random() * 240}px`);
    petals.appendChild(petal);
    petal.addEventListener("animationend", () => petal.remove());
  }

  heartButton.innerHTML = "<span aria-hidden=\"true\">♥</span> Pelukan terkirim";
});

const anniversary = new Date();
anniversary.setFullYear(anniversary.getFullYear(), anniversary.getMonth(), anniversary.getDate() + 30);
anniversary.setHours(20, 0, 0, 0);

function updateCountdown() {
  const remaining = Math.max(0, anniversary - new Date());
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  document.querySelector("#countdownDays").textContent = String(days).padStart(2, "0");
  document.querySelector("#countdownHours").textContent = String(hours).padStart(2, "0");
  document.querySelector("#countdownMinutes").textContent = String(minutes).padStart(2, "0");
  document.querySelector("#countdownSeconds").textContent = String(seconds).padStart(2, "0");
}

updateCountdown();
setInterval(updateCountdown, 1000);
