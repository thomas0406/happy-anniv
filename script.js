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

heartButton.addEventListener("click", () => {
  const message = "Sayang, satu tahun bersamamu adalah hadiah terindah dalam hidupku. Terima kasih selalu memilih kita dan membuat setiap hari terasa istimewa. Aku sayang kamu, hari ini, esok, dan seterusnya. Selamat hari jadi kita yang pertama! 💗";
  window.location.href = `https://wa.me/?text=${encodeURIComponent(message)}`;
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
