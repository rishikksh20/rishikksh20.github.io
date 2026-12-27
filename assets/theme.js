// Apply the preference before the page is painted, even on a return visit.
(() => {
  const root = document.documentElement;
  let choice;
  function restoreTheme() {
    try {
      choice = localStorage.getItem('theme');
    } catch { /* Storage is optional. */ }
    applyTheme();
  }

  function applyTheme() {
    const dark = choice === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    const button = document.querySelector('.theme-toggle');
    if (button) {
      button.hidden = false;
      button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', button.title);
    }
    document.querySelector('meta[name="theme-color"]').content =
      getComputedStyle(root).getPropertyValue('--paper').trim();
  }

  restoreTheme();
  window.addEventListener('pageshow', event => {
    if (event.persisted) restoreTheme();
  });
  window.addEventListener('storage', event => {
    if (event.key === 'theme') {
      choice = event.newValue;
      applyTheme();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    document.querySelector('.theme-toggle').addEventListener('click', () => {
      choice = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      try {
        localStorage.setItem('theme', choice);
      } catch { /* Keep the setting for this page. */ }
    });
  });
})();
