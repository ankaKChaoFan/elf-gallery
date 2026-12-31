const groups = [
  ['立体調整', { strength: '立体感', ipd: '瞳孔間距離', distance: '視距離' }],
  [
    '詳細設定',
    {
      phase: '左右位置',
      swap: '左右反転',
      guard: '二重像抑制',
      gain: 'クロストーク補正',
      stabilize: '揺れを抑える',
      lead: '動き予測',
    },
  ],
  ['表示テスト', { mode: '表示' }],
];

const tracking = new Map([
  ['キャリブレーションを読んでいる', '初期化中'],
  ['Reading calibration', '初期化中'],
  ['カメラを起動中', 'カメラ起動中'],
  ['Starting camera', 'カメラ起動中'],
  ['追従中', '追従中'],
  ['Tracking', '追従中'],
  ['顔が見えない', '顔未検出'],
  ['No face detected', '顔未検出'],
  ['位置が不正', '位置検出エラー'],
  ['Invalid position', '位置検出エラー'],
  ['センサーの出力が止まった', 'センサー停止'],
  ['Sensor stopped', 'センサー停止'],
]);

export function calibration(driver) {
  const { params } = driver;
  const diagnostics = document.createElement('output');
  diagnostics.className = 'diagnostics';
  const updates = [];
  const sections = groups.map(([title, labels]) => {
    const section = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    section.append(summary);
    for (const [key, label] of Object.entries(labels)) {
      const spec = params.byKey.get(key);
      const row = document.createElement('div');
      row.className = 'parameter';
      row.dataset.param = key;
      const name = document.createElement('label');
      name.textContent = label;
      const field = document.createElement(spec.type === 'select' ? 'select' : 'input');
      name.htmlFor = field.id = 'mn1-' + key;
      row.append(name, field);
      if (spec.type === 'select') {
        for (const [value, text] of Object.entries({ stereo: '立体', labels: 'L / R', border: '外枠' }))
          field.add(new Option(text, value));
        field.onchange = () => params.set(key, field.value);
        updates.push(() => (field.value = params.get(key)));
      } else if (spec.type === 'check') {
        field.type = 'checkbox';
        field.onchange = () => params.set(key, field.checked);
        updates.push(() => (field.checked = params.get(key)));
      } else {
        const { min, max, step, def } = spec;
        Object.assign(field, { type: 'range', min, max, step });
        field.oninput = () => params.set(key, field.valueAsNumber);
        field.ondblclick = () => params.set(key, def);
        const value = document.createElement('output');
        row.append(value);
        const auto = document.createElement('button');
        if (spec.auto) {
          auto.textContent = key === 'ipd' ? '実測' : '既定';
          auto.onclick = () => params.set(key, null);
          row.append(auto);
        }
        updates.push(() => {
          const n = params.get(key);
          field.value = n ?? (min + max) / 2;
          value.textContent = n === null ? '' : spec.format(n);
          auto.setAttribute('aria-pressed', String(n === null));
          field.setAttribute('aria-valuetext', value.textContent || auto.textContent);
        });
      }
      section.append(row);
    }
    if ('mode' in labels) section.append(diagnostics);
    const reset = document.createElement('button');
    reset.textContent = 'リセット';
    reset.onclick = () => params.reset(Object.keys(labels));
    section.append(reset);
    return section;
  });
  const refresh = () => updates.forEach((update) => update());
  params.addEventListener('change', refresh);
  refresh();
  function sync() {
    if (!diagnostics.parentElement.open) return;
    const { status, rate } = driver.tracker.state;
    const { w, h } = driver.last.raster;
    const text = [
      tracking.get(status),
      rate && Math.round(rate) + ' Hz',
      w + '×' + h,
      driver.status().diagnostics,
    ]
      .filter(Boolean)
      .join(' · ');
    if (diagnostics.textContent !== text) diagnostics.textContent = text;
  }
  return { sections, sync };
}
