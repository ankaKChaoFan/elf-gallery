// The SDK localizes errors before throwing them. Only known UI strings may
// cross this boundary; browser and device messages stay in the console.
const failures = [
  [/^(選択を中止|接続を中止|Selection cancelled|Connection cancelled)/, ''],
  [/^(接続を押して|Click Connect and select)/, 'もう一方のポートを選択'],
  [/^(MN1 は1台|Connect only one)/, '接続できるのは1台のみです'],
  [/^(開けない|Close other MN1 apps|Failed to execute 'open')/, 'ポートを開けませんでした'],
  [/^(機種が違う|Unexpected device)/, '非対応の機器です'],
  [/^(IF1 |No response from IF1)/, '本体から応答がありません'],
  [/^(本体の映像入力|Select the computer input)/, '映像入力を確認してください'],
  [/^(キャリブレーション|Invalid calibration)/, 'キャリブレーションエラー'],
  [/^(カメラの開始|Unexpected camera response)/, 'カメラエラー'],
  [/^(要求 .*に返事がない|No response to )/, '応答タイムアウト'],
  [/^(ポートを閉じた|ポートが閉じた|切断|Port closed|Disconnected)/, '接続が切れました'],
  [/^Web Serial/, 'Chrome / Edge で開いてください'],
];

function connectionError(error) {
  if (error.name === 'SecurityError' || error.name === 'NotAllowedError')
    return 'ポートへのアクセスが拒否されました';
  if (error.name === 'NotFoundError' || error.name === 'AbortError') return '';
  return failures.find(([pattern]) => pattern.test(error.message))?.[1] ?? '通信エラー';
}

export function connection(driver, open) {
  const panel = document.createElement('section');
  panel.className = 'connection';
  panel.innerHTML = `
    <div class="status-line">ELF-MN1 <span role="status"></span></div>
    <div class="actions">
      <button data-ui="connect" aria-keyshortcuts="C">接続</button>
      <button data-ui="show" aria-keyshortcuts="F">本体に表示</button>
      <button data-ui="current" aria-keyshortcuts="M" hidden>現在の画面に表示</button>
    </div>
    <p role="status" class="message"></p>`;
  const state = panel.querySelector('.status-line span');
  const message = panel.querySelector('.message');
  const [connect, show, current] = panel.querySelectorAll('button');
  let busy = false,
    requested = false,
    feedback = '',
    previous = '',
    lastFault = '';
  function sync() {
    const { onPanel, mode, view } = driver.last;
    const connected = driver.connected;
    const stereo = onPanel && mode === 'stereo' && view.routing;
    const status = busy
      ? '接続中'
      : !connected
        ? '未接続'
        : !onPanel
          ? '接続済み'
          : stereo
            ? '立体表示'
            : '平面表示';
    const { status: sensor, note } = driver.tracker.state;
    const fault = /^切断|^Disconnected:/.test(sensor) ? sensor : note;
    if (lastFault !== fault) {
      lastFault = fault;
      if (fault) console.warn('ELF-MN1', fault);
    }
    if (previous !== status) {
      previous = status;
      state.textContent = status;
      panel.classList.toggle('connected', connected);
      connect.textContent = connected && !busy ? '切断' : '接続';
    }
    show.hidden = onPanel;
    if (onPanel) current.hidden = true;
    if (!document.fullscreenElement) requested = false;
    const sizeError =
      requested && !onPanel && (driver.last.raster.w !== 3840 || driver.last.raster.h !== 2160);
    const problem = !busy && fault ? connectionError({ message: fault }) : '';
    const text =
      feedback ||
      problem ||
      (sizeError ? '3840 × 2160 が必要です' : !busy && !connected ? 'ポートを2つ選択' : '');
    message.classList.toggle(
      'error',
      !!problem || !!sizeError || (!!feedback && !busy && !show.disabled)
    );
    if (message.textContent !== text) message.textContent = text;
    return status === '立体表示';
  }

  async function toggle() {
    busy = true;
    feedback = '';
    connect.disabled = show.disabled = current.disabled = true;
    sync();
    try {
      if (driver.connected) await driver.disconnect();
      else
        await driver.connect((count) => {
          feedback = count ? 'もう一方のポートを選択　2/2' : 'ポートを選択　1/2';
          sync();
        });
      feedback = '';
    } catch (error) {
      feedback = connectionError(error);
      if (feedback) console.warn('ELF-MN1', error);
    } finally {
      busy = false;
      connect.disabled = show.disabled = current.disabled = false;
      sync();
      if (feedback) open();
    }
  }

  async function display(manual) {
    feedback = '';
    show.disabled = current.disabled = true;
    sync();
    const delay = setTimeout(() => {
      if (driver.asking) {
        feedback = '画面へのアクセスを許可してください';
        open();
        sync();
      }
    }, 400);
    try {
      await driver.show(document.documentElement, { current: manual });
      requested = true;
      current.hidden = true;
      feedback = '';
    } catch (error) {
      current.hidden = false;
      if (error.manual) {
        feedback = /^(ここが MN1|If this is the MN1)/.test(error.message)
          ? ''
          : '本体の画面に移動して M';
      } else {
        console.warn('ELF-MN1', error);
        feedback = '全画面表示に失敗しました';
      }
      open();
    } finally {
      clearTimeout(delay);
      show.disabled = current.disabled = false;
      driver.frame();
      sync();
    }
  }
  connect.onclick = toggle;
  show.onclick = () => display(false);
  current.onclick = () => display(true);
  return { panel, sync, buttons: { c: connect, f: show, m: current } };
}
