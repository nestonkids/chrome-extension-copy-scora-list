const copyBtn = document.getElementById('copy-btn');
const statusDiv = document.getElementById('status');

// ステータス表示ヘルパー
function setStatus(message, type) {
  statusDiv.innerText = message || '';
  statusDiv.className = type || '';
}

// アクティブなタブを取得
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

// ポップアップを開いた時点で、対象テーブルの有無を判定してボタンの有効/無効を切り替える
async function init() {
  try {
    const tab = await getActiveTab();
    if (!tab) {
      setStatus('アクティブなタブが見つかりません。', 'error');
      return;
    }

    // 各フレームで #list_data_table の有無をチェック
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: () => !!document.querySelector('#list_data_table')
    });
    const found = results.some(r => r.result === true);

    if (found) {
      // 対象ページ → ボタン有効
      copyBtn.disabled = false;
      setStatus('', '');
    } else {
      // 対象外ページ → ボタン無効（テキストは表示しない。グレー表示で判別）
      copyBtn.disabled = true;
      setStatus('', '');
    }
  } catch (err) {
    // chrome:// 等、スクリプトを実行できないページ → ボタン無効（テキストなし）
    console.error(err);
    copyBtn.disabled = true;
    setStatus('', '');
  }
}

copyBtn.addEventListener('click', async () => {
  if (copyBtn.disabled) return;
  setStatus('処理中...', '');

  try {
    const tab = await getActiveTab();
    if (!tab) {
      throw new Error('アクティブなタブが見つかりません。');
    }

    // scripting でアクティブなタブ内でテーブルを解析する
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true }, // iframe も含めてすべて探す
      func: extractTableData
    });

    // results には各フレームでの実行結果が入る。#list_data_table が見つかったフレームの結果を使用する。
    const validResult = results.find(r => r.result && r.result.length > 0);

    if (!validResult || !validResult.result) {
      throw new Error('対象のテーブル（#list_data_table）が見つかりません。');
    }

    const tsvText = validResult.result;

    // ポップアップ側でクリップボードへ書き込む
    await navigator.clipboard.writeText(tsvText);

    // 完了通知は元の画面（対象タブ）上に表示する
    const rowCount = tsvText.split('\n').length;
    await chrome.scripting.executeScript({
      target: { tabId: tab.id }, // トップフレームに1つだけ表示
      func: showCopyToast,
      args: [rowCount]
    });

    // 通知はページ側に出すので、ポップアップは閉じる
    window.close();
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'コピーに失敗しました。', 'error');
  }
});

init();

// 対象タブ（ページ）のコンテキストで実行され、完了通知を画面上部に表示する
function showCopyToast(rowCount) {
  const message = '出席状況一覧をコピーしました（' + rowCount + '件）';

  const id = '__scora_copy_toast__';
  const existing = document.getElementById(id);
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = id;
  el.textContent = message;
  el.style.cssText = [
    'position:fixed',
    'top:20px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2147483647',
    'background:#0e5a2b',          // 濃いグリーン
    'color:#fff',
    'padding:14px 22px',
    'border-radius:6px',
    'font-size:15px',
    'font-weight:bold',
    'font-family:sans-serif',
    'box-shadow:0 4px 12px rgba(0,0,0,0.35)',
    'opacity:0',
    'transition:opacity 0.2s'
  ].join(';');
  document.body.appendChild(el);

  requestAnimationFrame(() => { el.style.opacity = '1'; });
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 200);
  }, 1200);
}

// この関数はアクティブなWebページ（またはその中のiframe）のコンテキストで実行されます
//
// 出席状況一覧テーブルは列ごとに固有の class（*_disp 等）が付与されているため、
// ヘッダー文字列ではなく class 名でセルを特定する。これにより、
//   - 「名前」セル（ローマ字 + 漢字名）を漢字／ローマ字の2列に分割
//   - 「電話番号／性別／年齢」が同居する1セルから性別・年齢を個別に抽出
// といった分割を、列のズレなく安定して行える。
function extractTableData() {
  const table = document.querySelector('#list_data_table');
  if (!table) return null;

  // 改行・連続スペースを1つにまとめてトリム
  const collapse = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // class 名でセルを特定してテキストを取得
  const cellText = (row, selector) => {
    const cell = row.querySelector(selector);
    return cell ? collapse(cell.innerText) : '';
  };

  // 班（同セル内の先生名 .coach_disp は除外）
  const lessonText = (row) => {
    const cell = row.querySelector('td.lesson_disp');
    if (!cell) return '';
    const clone = cell.cloneNode(true);
    clone.querySelectorAll('.coach_disp').forEach((n) => n.remove());
    return collapse(clone.innerText);
  };

  // 名前（漢字）／フリガナ（ローマ字）
  // tip_spot セルは <a><span(70%)>ローマ字</span><br><span>漢字名</span></a> の構造。
  // 展開表示（all_spot）でも tip_spot は DOM 上に残り、余計な予約枠 span を含まないため常にこちらを使う。
  const nameParts = (row) => {
    const cell = row.querySelector('td.tip_spot');
    if (!cell) return { kanji: '', romaji: '' };
    const spans = cell.querySelectorAll('a span');
    const romaji = spans.length >= 1 ? collapse(spans[0].innerText) : '';
    const kanji = spans.length >= 2 ? collapse(spans[1].innerText) : '';
    return { kanji, romaji };
  };

  // 性別／年齢（電話番号 .tel_disp と同居する class なしセル）
  // 性別は .sex_disp（"女／" 等）、年齢は class を持たない素の span。
  const sexAge = (row) => {
    const sexSpan = row.querySelector('.sex_disp');
    let sex = '';
    let age = '';
    if (sexSpan) {
      sex = collapse(sexSpan.innerText).replace(/[／/]/g, ''); // 末尾の区切り「／」を除去
      const container = sexSpan.parentElement;
      if (container) {
        const ageSpan = Array.from(container.querySelectorAll('span')).find(
          (s) => !s.classList.contains('tel_disp') && !s.classList.contains('sex_disp')
        );
        if (ageSpan) age = collapse(ageSpan.innerText);
      }
    }
    return { sex, age };
  };

  // Excel/スプレッドシート用のエスケープ処理
  const escapeTsv = (text) => {
    if (text.includes('"') || text.includes('\n') || text.includes('\t')) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };

  // データ行 = 生徒番号セル（td.manage_no_disp）を持つ行（ヘッダー行は持たない）
  const dataRows = Array.from(table.querySelectorAll('tr')).filter(
    (row) => row.querySelector('td.manage_no_disp')
  );
  if (dataRows.length === 0) return null;

  const tsvLines = dataRows.map((row) => {
    const name = nameParts(row);
    const sa = sexAge(row);

    const columns = [
      cellText(row, 'td.calendar_date_disp'),                           // 日付
      cellText(row, 'td.final_attend_date_disp'),                       // 最終日
      cellText(row, 'td.school_disp'),                                  // スクール
      cellText(row, 'td.course_disp'),                                  // コース
      cellText(row, 'td.reservation_spot_disp'),                        // 予約枠
      cellText(row, 'td.reservation_calendar_start_and_end_time_disp'), // 予約枠の時間
      lessonText(row),                                                  // 班
      '',                                                               // （空列・班と生徒番号の間にタブ1つ）
      cellText(row, 'td.manage_no_disp'),                              // 生徒番号
      name.kanji,                                                       // 名前（漢字）
      name.romaji,                                                      // フリガナ（ローマ字）
      sa.sex,                                                           // 性別
      sa.age,                                                           // 年齢
    ];

    return columns.map(escapeTsv).join('\t');
  });

  return tsvLines.join('\n');
}
