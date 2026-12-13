const clock = document.getElementById("clock");

function updateClock() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  clock.textContent =
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} // ` +
    `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

updateClock();
setInterval(updateClock, 1000);

document.querySelectorAll(".filter").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector(".filter.active")?.classList.remove("active");
    button.classList.add("active");

    const filter = button.dataset.filter;
    let visible = 0;

    document.querySelectorAll(".project-card").forEach((card) => {
      const show = filter === "all" || card.dataset.lang === filter;
      card.classList.toggle("hidden", !show);
      if (show) visible += 1;
    });

    document.getElementById("project-count").textContent =
      String(visible).padStart(2, "0");
  });
});
