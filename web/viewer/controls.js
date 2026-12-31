import { connection } from './connection.js';
import { calibration } from './calibration.js';

function shortcuts({ name, playback, depth, serial, touch }) {
  const rows = [];
  if (touch) {
    if (!name) rows.push(['タップ', '作品選択']);
    else rows.push(['タップ', 'メニュー']);
    if (playback) rows.push(['長押し', '設定'], ['ドラッグ', '視点移動'], ['ピンチ', 'ズーム']);
  } else {
    rows.push(['P', '設定']);
    if (serial) rows.push(['C', '接続・切断'], ['F', '本体に表示'], ['M', '現在の画面に表示']);
    if (!name) rows.push(['矢印キー', '作品選択'], ['Enter', '決定']);
    if (playback?.hasTour) rows.push(['A', '自動カメラ']);
    if (name) rows.push(['Space', '一時停止・再開']);
    if (depth && serial) rows.push(['↑ ↓', '奥行き'], ['D', '奥行き比較']);
    if (playback) {
      if (playback.views > 1) rows.push(['1〜' + Math.min(9, playback.views), '視点切替']);
      rows.push(['ドラッグ', '視点移動'], ['ホイール', 'ズーム'], ['ダブルクリック', '視点リセット']);
    }
    if (serial && name === 'ripple') rows.push(['← →', '左右位置'], ['S', '左右反転']);
  }
  return (
    '<summary>操作方法</summary><table>' +
    rows.map(([key, label]) => `<tr><th scope="row">${key}</th><td>${label}</td></tr>`).join('') +
    '</table>'
  );
}

export function createControls(driver, titles, layout) {
  driver.frame();
  const serial = !!navigator.serial;
  const touch = matchMedia('(pointer:coarse)').matches;
  const tools = document.querySelector('.viewer-tools');
  const menu = document.querySelector('.settings-button');
  const root = document.createElement('section');
  root.className = 'mn1-ui';
  root.tabIndex = -1;
  root.hidden = true;
  root.setAttribute('aria-label', '設定');
  root.innerHTML = `
    <header><h1></h1><button class="close" aria-label="設定を閉じる" aria-keyshortcuts="P"><kbd>P</kbd> ×</button></header>
    <div class="scene-options"></div>
    <details></details>
    <label class="layout">表示範囲</label>
    <nav class="scene-links"></nav>`;
  const slot = root.querySelector('.scene-options');
  const help = root.querySelector('details');
  const links = root.querySelector('.scene-links');
  const view = root.querySelector('.layout');
  view.append(layout);
  view.hidden = touch && !serial;
  const notice = document.createElement('output');
  notice.className = 'notice';
  notice.hidden = true;
  document.body.append(root, notice);
  const device = serial && connection(driver, () => setOpen(true));
  if (serial) slot.before(device.panel);
  let name,
    tuning,
    timer,
    notification,
    lastPanel = false,
    wasStereo = false;
  let seen = false;
  try {
    seen = sessionStorage.getItem('elf.intro') === '1';
  } catch {}

  function setOpen(open) {
    if (!open && root.contains(document.activeElement)) document.activeElement.blur();
    tools.classList.remove('active');
    root.hidden = !open;
    if (open) {
      root.scrollTop = 0;
      root.focus({ preventScroll: true });
    }
    menu.setAttribute('aria-expanded', String(open));
  }
  const toggle = () => setOpen(root.hidden);
  root.querySelector('.close').onclick = toggle;
  menu.onclick = toggle;
  tools.querySelector('button').onclick = toggle;

  function showTools(event) {
    if (
      !name ||
      !root.hidden ||
      root.contains(event.target) ||
      (event.buttons && event.type === 'pointermove')
    )
      return;
    tools.classList.add('active');
    clearTimeout(timer);
    timer = setTimeout(() => tools.classList.remove('active'), 2400);
  }
  addEventListener('pointermove', showTools);
  addEventListener('pointerdown', showTools);

  function notify(text) {
    clearTimeout(notification);
    notice.textContent = text;
    notice.hidden = false;
    notification = setTimeout(() => (notice.hidden = true), 1600);
  }
  addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'p') toggle();
    else if (serial && Object.hasOwn(device.buttons, key)) {
      if (root.hidden && key === 'c') setOpen(true);
      device.buttons[key].click();
    } else if (!serial && key === 'c') notify('Chrome / Edge で開いてください');
    else if (serial && name === 'ripple' && !event.target.matches('input,select')) {
      const { params } = driver;
      if (key === 's') {
        params.set('swap', !params.get('swap'));
        notify(params.get('swap') ? '左右反転 ON' : '左右反転 OFF');
      } else if (key === 'arrowleft' || key === 'arrowright') {
        params.nudge('phase', (key === 'arrowleft' ? -1 : 1) * (event.shiftKey ? 5 : 1));
        notify('左右位置 ' + params.get('phase').toFixed(2));
      } else return;
    } else return;
    event.preventDefault();
  });

  function refresh() {
    if (!name) driver.frame();
    const stereo = serial && device.sync();
    if (driver.last.onPanel !== lastPanel || (stereo && !wasStereo)) setOpen(false);
    lastPanel = driver.last.onPanel;
    wasStereo = stereo;
    if (name === 'ripple' && !root.hidden) tuning?.sync();
  }
  setInterval(refresh, 250);

  function mount(sceneName, playback, depth) {
    name = sceneName;
    tools.hidden = !name;
    slot.replaceChildren();
    root.querySelector('h1').textContent = titles[name] || '設定';
    playback?.mount(slot);
    if (serial) depth?.mount(slot);
    if (name === 'ripple' && serial) {
      tuning ??= calibration(driver);
      slot.append(...tuning.sections);
    }
    help.open = false;
    help.innerHTML = shortcuts({ name, playback, depth, serial, touch });
    links.innerHTML = name ? '<a href="./">← 作品一覧</a>' : '';
    const parts = ['shrine', 'torii', 'lantern'];
    if (parts.includes(name)) {
      for (const id of parts) {
        if (id !== name)
          links.insertAdjacentHTML('beforeend', `<a href="gallery.html?scene=${id}">${titles[id]}</a>`);
      }
    }
  }

  function begin() {
    setOpen(false);
    notice.hidden = true;
    mount(null);
    refresh();
  }
  function reveal(query) {
    const setup = query.get('setup');
    if (
      setup === '1' ||
      (!seen && !driver.last.onPanel && !query.has('still') && !query.has('measure') && setup !== '0')
    ) {
      setOpen(true);
      seen = true;
      try {
        sessionStorage.setItem('elf.intro', '1');
      } catch {}
    }
  }
  return {
    toggle,
    mount,
    begin,
    reveal,
    get open() {
      return !root.hidden;
    },
  };
}
