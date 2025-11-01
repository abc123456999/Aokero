<script>
  (function initTheme() {
    const saved = localStorage.getItem("um-theme");
    if (saved === "light") {
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
    }
  })();

  function toggleTheme() {
    const html = document.documentElement;
    const isLight = html.classList.toggle("light");
    localStorage.setItem("um-theme", isLight ? "light" : "dark");
  }
</script>
