import { createDriver } from '../vendor/elf-mn1.js';
import { scenes } from '../scenes/index.js';
import { createControls } from './controls.js';
import { viewport } from './viewport.js';

const works = ['shrine', 'hearth'];
const titles = {
  shrine: '潮の参道',
  hearth: '暖炉の薪',
  ripple: 'Ripple',
  torii: '鳥居',
  lantern: '石灯籠',
};
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';
const tune =
  '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 6h3m5 0h10M1 14h10m5 0h3"/><circle cx="6.5" cy="6" r="2.5"/><circle cx="13.5" cy="14" r="2.5"/></svg>';
const mark =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="11" height="16" rx="4"/><rect x="10" y="4" width="11" height="16" rx="4"/></svg>';
const cover = (id) => 'covers/' + (works.includes(id) || id === 'ripple' ? id : 'shrine') + '.webp';

document.body.innerHTML = `
  <main aria-label="作品一覧" hidden>
    <header class="bar"><h1>${mark}elf-gallery</h1>
      <button class="settings-button" aria-keyshortcuts="P">${tune}設定 <kbd>P</kbd></button>
    </header>
    <div class="collection">
      <div class="works">${works
        .map(
          (id) => `
        <a data-scene="${id}" href="gallery.html?scene=${id}">
          <img src="${cover(id)}" alt=""><span>${titles[id]}</span>${arrow}
        </a>`
        )
        .join('')}
      </div>
      <a data-scene="ripple" href="ripple.html">
        <img src="${cover('ripple')}" alt=""><span>Ripple</span>
        ${navigator.serial ? '<small>立体調整</small>' : ''}${arrow}
      </a>
    </div>
  </main>
  <nav class="viewer-tools" aria-label="鑑賞メニュー" hidden>
    <a href="./" aria-label="作品一覧"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 2h6v6H2zM12 2h6v6H12zM2 12h6v6H2zM12 12h6v6H12z"/></svg></a>
    <button type="button" aria-label="設定" aria-keyshortcuts="P">${tune}</button>
  </nav>
  <div class="cover" hidden><img alt=""><div class="load-error" hidden>
    <span role="alert">読み込み失敗</span><button>再試行</button><a href="./">作品一覧</a>
  </div></div>`;
const main = document.querySelector('main');
const collection = document.querySelector('.collection');
const cards = [...collection.querySelectorAll('a')];
const poster = document.querySelector('.cover');
const error = poster.querySelector('.load-error');
const stored = (key) => {
  try {
    return localStorage.getItem('elf.gallery.' + key);
  } catch {
    return null;
  }
};
function save(key, value) {
  try {
    localStorage.setItem('elf.gallery.' + key, value);
  } catch {}
}

const driver = await createDriver();
const controls = createControls(driver, titles, viewport(driver));
let current, loading, fade;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

function showCollection() {
  poster.hidden = true;
  document.title = 'elf-gallery';
  main.hidden = false;
  const last = stored('last');
  for (const card of cards) card.classList.toggle('last', card.dataset.scene === last);
  collection.scrollTop = Number(stored('scroll')) || 0;
  const selected = cards.find((card) => card.dataset.scene === last);
  if (selected) selected.scrollIntoView({ block: 'nearest' });
}

async function route() {
  if (!main.hidden) save('scroll', collection.scrollTop);
  current?.abort();
  clearTimeout(fade);
  controls.begin();
  const query = new URLSearchParams(location.search);
  const id = location.pathname.endsWith('/ripple.html')
    ? 'ripple'
    : location.pathname.endsWith('/gallery.html')
      ? Object.hasOwn(scenes, query.get('scene'))
        ? query.get('scene')
        : 'shrine'
      : null;
  loading = !!id;
  if (!id) return showCollection();
  current = new AbortController();
  const { signal } = current;
  document.title = titles[id] + ' · elf-gallery';
  error.hidden = true;
  main.hidden = true;
  poster.querySelector('img').src = cover(id);
  poster.hidden = false;
  poster.classList.remove('fade');
  try {
    const { start } = await import('./main.js');
    if (signal.aborted) return;
    await start(id, driver, signal, controls, () => {
      if (signal.aborted) return;
      loading = false;
      save('last', ['torii', 'lantern'].includes(id) ? 'shrine' : id);
      controls.reveal(query);
      if (query.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches)
        poster.hidden = true;
      else {
        poster.classList.add('fade');
        fade = setTimeout(() => (poster.hidden = true), 550);
      }
    });
  } catch (e) {
    if (signal.aborted) return;
    console.error(e);
    current.abort();
    controls.begin();
    loading = false;
    error.hidden = false;
  }
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (
    !link ||
    e.defaultPrevented ||
    e.button ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    link.target ||
    link.origin !== location.origin
  )
    return;
  e.preventDefault();
  history.pushState(null, '', link.href);
  route();
});
error.querySelector('button').onclick = () => route();
addEventListener('popstate', route);
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape' && controls.open) {
    controls.toggle();
    return;
  }
  if (main.hidden || controls.open || loading || !e.key.startsWith('Arrow')) return;
  e.preventDefault();
  const index = cards.indexOf(document.activeElement);
  const step = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1;
  const next =
    index < 0
      ? collection.querySelector('.last') || cards[0]
      : cards[(index + step + cards.length) % cards.length];
  next.focus();
  next.scrollIntoView({ block: 'nearest' });
});
route();
