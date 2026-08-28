// Preload mínimo — a aplicação roda como página web normal.
window.addEventListener("DOMContentLoaded", () => {
  const title = document.title;
  if (title) {
    document.title = title;
  }
});