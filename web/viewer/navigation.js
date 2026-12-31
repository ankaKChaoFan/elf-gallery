const titles = {
  shrine: '潮の参道',
  hearth: '暖炉の薪',
  ripple: 'Ripple',
  torii: '鳥居',
  lantern: '石灯籠',
};

export function loadError(error) {
  console.error(error);
  const back = document.createElement('a');
  back.className = 'load-error';
  back.href = './';
  back.textContent = '作品を読み込めませんでした。作品一覧に戻る';
  document.body.replaceChildren(back);
}

export function navigation(scene, open) {
  document.title = titles[scene] + ' · elf-gallery';
  const tools = document.createElement('nav');
  tools.className = 'viewer-tools';
  tools.innerHTML = `
    <a href="./" aria-label="作品一覧"><svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2 2h6v6H2zM12 2h6v6h-6zM2 12h6v6H2zM12 12h6v6h-6z"/>
    </svg></a>
    <button type="button" aria-label="設定" aria-keyshortcuts="P"><svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M1 6h3m5 0h10M1 14h10m5 0h3"/><circle cx="6.5" cy="6" r="2.5"/><circle cx="13.5" cy="14" r="2.5"/>
    </svg></button>`;
  document.body.append(tools);
  let timer;
  function show() {
    tools.classList.add('active');
    clearTimeout(timer);
    timer = setTimeout(() => tools.classList.remove('active'), 2400);
  }
  addEventListener('pointermove', (event) => {
    if (!event.buttons) show();
  });
  addEventListener('pointerdown', show);
  tools.querySelector('button').onclick = (event) => {
    event.currentTarget.blur();
    tools.classList.remove('active');
    open();
  };
}

export function sceneLinks(root, scene, driver) {
  const nav = document.createElement('nav');
  nav.className = 'scene-links';
  function link(name, href) {
    const a = document.createElement('a');
    a.textContent = name;
    a.href = href;
    nav.append(a);
  }
  link('作品一覧', './');
  for (const id of Object.keys(titles)) {
    if (id === scene) continue;
    if (['torii', 'lantern'].includes(id) && !['shrine', 'torii', 'lantern'].includes(scene)) continue;
    link(titles[id], id === 'ripple' ? 'ripple.html?setup=1' : 'gallery.html?scene=' + id);
  }
  nav.addEventListener('click', async (event) => {
    if (!driver.connected || !event.target.href || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    const href = event.target.href;
    await driver.disconnect();
    location.assign(href);
  });
  root.append(nav);
}
