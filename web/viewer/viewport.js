// The MN1 exposes a portrait aperture within a landscape desktop. Keep the
// physical raster untouched and move only the HTML controls into view.
export function viewport(driver) {
  const body = document.body;
  let preference = 'auto';
  try {
    preference = localStorage.getItem('elf.layout') || preference;
  } catch {}
  const selector = document.createElement('select');
  selector.setAttribute('aria-label', '表示範囲');
  selector.add(new Option('自動', 'auto'));
  selector.add(new Option('中央', 'center'));
  selector.add(new Option('全体', 'wide'));
  selector.value = preference;
  selector.onchange = () => {
    preference = selector.value;
    try {
      localStorage.setItem('elf.layout', preference);
    } catch {}
    resize();
  };
  let previous;
  function resize() {
    const frame = driver.last;
    const scale = devicePixelRatio || 1;
    const width = Math.min(innerWidth, innerHeight / 2);
    const centered = { x: (innerWidth - width) / 2, width };
    let area;
    if (frame?.onPanel) {
      area = { x: frame.viewport.x / scale, width: frame.viewport.width / scale };
    } else if (preference === 'center') area = centered;
    else if (preference === 'auto') area = driver.visibleArea();
    // An ordinary 4K display can have the same dimensions. Keep the override
    // within reach even when the user has selected the full desktop.
    const x = area?.x ?? 0,
      w = area?.width ?? innerWidth;
    const key = [x, w, innerHeight, !!area, !!frame?.onPanel].join('/');
    if (previous === key) return;
    previous = key;
    body.style.setProperty('--x', x + 'px');
    body.style.setProperty('--w', w + 'px');
    body.style.setProperty('--unit', Math.max(14, Math.min(42, w / 27, innerHeight / 43)) + 'px');
    body.classList.toggle('portrait', !!area);
    selector.disabled = !!frame?.onPanel;
  }
  addEventListener('resize', resize);
  driver.addEventListener('change', resize);
  // Moving the window between monitors need not fire a resize event.
  setInterval(resize, 350);
  resize();
  return selector;
}
