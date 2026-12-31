// The viewer owns the controls. Each scene defines what its levels mean.
// D previews the reference without updating the saved preference.
export function depthControl({ scene, label, title, min, max, initial, reference, format }) {
  const storageKey = 'elf.' + scene + '.depth';
  let level = initial,
    compare = false,
    slider,
    output;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null && /^\d+$/.test(saved) && +saved >= min && +saved <= max) level = Number(saved);
  } catch {
    /* Private browsing can disable storage. */
  }
  const value = () => (compare ? reference : level);
  function refresh() {
    if (!slider) return;
    slider.value = String(value());
    output.textContent = format(value(), compare);
    slider.setAttribute('aria-valuetext', output.textContent);
  }
  function select(next) {
    compare = false;
    level = Math.max(min, Math.min(max, next));
    try {
      localStorage.setItem(storageKey, String(level));
    } catch {}
    refresh();
  }
  return {
    value,
    comparing: () => compare,
    mount(root) {
      const row = document.createElement('label');
      row.className = 'scene-depth ' + scene + '-depth';
      slider = document.createElement('input');
      slider.type = 'range';
      slider.min = String(min);
      slider.max = String(max);
      slider.step = '1';
      slider.addEventListener('input', () => select(slider.valueAsNumber));
      output = document.createElement('span');
      row.append(label, slider, output);
      row.title = title;
      root.append(row);
      refresh();
    },
    key(key) {
      if (key === 'd') {
        compare = !compare;
        refresh();
      } else if (key === 'arrowup' || key === 'arrowdown') {
        select(value() + (key === 'arrowup' ? 1 : -1));
      } else return false;
      return true;
    },
  };
}
