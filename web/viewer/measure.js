// Opt-in frame pacing test. Keep only minute summaries on this browser.
// No overlay, sensor data or upload. An interrupted minute is discarded.
export function frameLog(scene) {
  const key = 'elf.frameLog',
    rows = [];
  let previous,
    seconds = 0,
    intervals = [];
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      /* Console only. */
    }
  };
  save();
  return (dt, mode, canvas) => {
    if (previous !== mode || dt <= 0 || document.hidden) {
      previous = mode;
      seconds = 0;
      intervals = [];
      return;
    }
    seconds += dt;
    intervals.push(dt * 1000);
    if (seconds < 60) return;
    intervals.sort((a, b) => a - b);
    const row = {
      scene,
      mode,
      size: canvas.width + '×' + canvas.height,
      fps: Math.round((intervals.length * 10) / seconds) / 10,
      p95: Math.round(intervals[Math.ceil(intervals.length * 0.95) - 1] * 10) / 10,
    };
    rows.push(row);
    if (rows.length > 12) rows.shift();
    save();
    console.table([row]);
    seconds = 0;
    intervals = [];
  };
}
