document.getElementById('year').textContent = new Date().getFullYear();
const links = [...document.querySelectorAll('.navigation a[href^="#"], .navigation a[data-section]')];
// A local preview can have a sidebar link that opens its full page.
const sections = links.map(link => document.getElementById(link.dataset.section || link.hash.slice(1)));
function markSection() {
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  // Lower sections can share the same scroll position on tall screens.
  const target = sections.find(section => '#' + section.id === location.hash);
  const active = atEnd ? (target && target.getBoundingClientRect().top >= 0 ? target : sections.at(-1)) :
    sections.findLast(section => section.getBoundingClientRect().top <= 100) || sections[0];
  for (const [index, link] of links.entries()) {
    if (sections[index] === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
addEventListener('scroll', markSection, { passive: true });
addEventListener('resize', markSection);
addEventListener('pageshow', markSection);
addEventListener('hashchange', markSection);
markSection();
