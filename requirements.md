# Chrome拡張機能による表データコピー機能 要件定義・設計書

本ドキュメントは、指定されたWebページ（出席状況一覧画面など）の表（テーブル）データから特定の列データのみを抽出し、クリップボードにコピーするChrome拡張機能の要件と実装についてまとめたものです。

---

## 1. 要件定義

### 1.1. 背景・目的
「出席状況一覧」等の画面に表示されている表データから、必要な項目のみをExcelやスプレッドシート等に素早く貼り付けて活用できるよう、指定されたデータ列だけをワンクリックでクリップボードにコピー可能にします。

### 1.2. コピー仕様
1. **対象テーブル**: IDが `#list_data_table` の要素。
2. **コピー対象項目（列）**: 以下の **12列** を、この順に抽出します。
   * 日付 / 最終日 / スクール / コース / 予約枠 / 予約枠の時間 / 班 / （空列） / 生徒番号 / **名前（漢字）** / **フリガナ（ローマ字）** / **性別** / **年齢**
   * ※ 班と生徒番号の間に空列（タブ1つ）を挿入します。
   * ※ 不要な列（チェックボックスや、アクションボタンのみのセルなど）は自動的にスキップされます。
3. **セルの分割抽出**: 元テーブルでは複数の値が1セルに同居しているため、以下のとおり分割して出力します。
   * **名前セル**（`td.tip_spot`）: `ローマ字 + 漢字名` を、**名前（漢字）** と **フリガナ（ローマ字）** の2列に分割します。
   * **電話番号／性別／年齢セル**（`.tel_disp` / `.sex_disp` + 年齢が同居）: ここから **性別**（末尾の区切り「／」は除去）と **年齢** のみを抽出します。**電話番号は出力に含めません**。
   * **班セル**（`td.lesson_disp`）: 同セル内の先生名（`.coach_disp`）は除外します。
4. **列の特定方法**: ヘッダー文字列ではなく、各セルに付与された **class 名（`*_disp` 等）** で列を特定します。これにより列のズレや、ヘッダー文字列の部分一致による二重出力を防ぎます。
5. **ヘッダー行の除外**: コピーされるテキストには見出し行（ヘッダー）は含めず、**データ行のみ**（`td.manage_no_disp` を持つ行）とします。
6. **コピー形式**: **TSV（タブ区切り）形式**。値にタブ・改行・引用符が含まれる場合は `"` で囲んでエスケープします。
7. **動作保証（互換性）**: ポップアップ側から `navigator.clipboard.writeText` でクリップボードへ書き込みます。

### 1.3. UI / 操作方法

#### ポップアップ
- 幅はコンテンツ（ボタンのテキスト）に合わせて自動調整されます。
- ボタンには末尾にコピーアイコン（インラインSVG）を表示します。
- **対象ページ判定**: ポップアップを開いた時点で対象テーブル（`#list_data_table`）の有無を判定し、ボタンの見た目で有効／無効を示します。
  * **対象ページ**: ボタン有効（青／クリック可能）。
  * **対象外ページ**: ボタン無効（グレー／`not-allowed`、半透明）。テキストメッセージは表示しません。
- **完了通知**: コピー成功時の通知は**ポップアップではなく元の画面（対象タブ）上**に表示します。画面上部に独自トースト（濃いグリーン・太字）を **約1.2秒** 表示します。通知後、ポップアップは自動的に閉じます。

#### ツールバーアイコン（コピー可否の表示）
- 対象サイト（`buscatch.net` の `/sc/admin/` 配下）でのみ動く content script（`detect.js`）が `#list_data_table` の有無を検出します。
  * **テーブルあり（コピー可能）**: アイコンを **青（有効）** に切り替えます。
  * **テーブルなし／対象外ページ**: 既定の **グレー（無効）** アイコンのままです。
- 切り替えは `background.js`（service worker）が `chrome.action.setIcon` で行い、ページ遷移開始時にグレーへリセットします（古い「青」が残らないようにするため。`status` のみ参照し追加権限は不要）。
- 追加権限は **対象サイト（`*://*.buscatch.net/sc/admin/*`）のみ**で、`<all_urls>` や `tabs` 権限は使用しません。
- 拡張機能管理画面に表示されるブランドアイコン（`icons`）は常に青です。

#### 操作手順
1. 対象ページ（出席状況一覧）で拡張機能のアイコンをクリックしてポップアップを表示します。
2. 「**出席状況一覧をコピー**」ボタンをクリックします。
3. 元の画面上に「出席状況一覧をコピーしました（N件）」と通知が表示され、クリップボードにデータが保存されます。

---

## 2. ファイル構成

```text
copy-schola-list/
├── manifest.json      # 拡張機能のメタデータ、権限設定、アイコン、content script / background
├── popup.html         # ポップアップ画面のUI
├── popup.js           # コピー処理およびアクティブタブ内のテーブル解析ロジック
├── detect.js          # 対象サイトで #list_data_table の有無を検出（content script）
├── background.js      # ツールバーアイコンの青/グレー切り替え（service worker）
├── README.md          # 利用者向けの説明
├── .github/
│   └── workflows/
│       └── release.yml  # タグ(v*) push で zip 化しリリースに添付
└── icons/             # 拡張機能アイコン（「S」モチーフ・角丸）
    ├── icon16.png         # 有効（青）
    ├── icon32.png
    ├── icon48.png
    ├── icon128.png
    ├── icon_gray16.png    # 無効（グレー）
    ├── icon_gray32.png
    ├── icon_gray48.png
    └── icon_gray128.png
```

---

## 3. ソースコード詳細

### 3.1. [manifest.json](file:///C:/Users/yu-chan/data/projects/copy-schola-list/manifest.json)
```json
{
  "manifest_version": 3,
  "name": "copy-schola-list",
  "version": "0.1.1",
  "description": "出席状況一覧のテーブルデータをクリップボードにコピーします。",
  "permissions": [
    "activeTab",
    "scripting"
  ],
  "icons": {
    "16": "icons/icon16.png",
    "32": "icons/icon32.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["*://*.buscatch.net/sc/admin/*"],
      "js": ["detect.js"],
      "run_at": "document_idle"
    }
  ],
  "action": {
    "default_popup": "popup.html",
    "default_icon": {
      "16": "icons/icon_gray16.png",
      "32": "icons/icon_gray32.png",
      "48": "icons/icon_gray48.png",
      "128": "icons/icon_gray128.png"
    }
  }
}
```

### 3.4. [detect.js](file:///C:/Users/yu-chan/data/projects/copy-schola-list/detect.js)
対象サイト（`buscatch.net` の `/sc/admin/` 配下）でのみ実行され、対象テーブルがあれば background に通知します。
```javascript
(function () {
  if (document.querySelector('#list_data_table')) {
    chrome.runtime.sendMessage({ type: 'scora-copyable' });
  }
})();
```

### 3.5. [background.js](file:///C:/Users/yu-chan/data/projects/copy-schola-list/background.js)
ツールバーアイコンの青（有効）/グレー（無効）を切り替える service worker。
```javascript
const ICON_BLUE = {
  16: 'icons/icon16.png',
  32: 'icons/icon32.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png'
};

const ICON_GRAY = {
  16: 'icons/icon_gray16.png',
  32: 'icons/icon_gray32.png',
  48: 'icons/icon_gray48.png',
  128: 'icons/icon_gray128.png'
};

// ページ読み込み開始時にグレーへリセット
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    chrome.action.setIcon({ tabId, path: ICON_GRAY }).catch(() => {});
  }
});

// 対象テーブルを検出したタブのアイコンを青へ
chrome.runtime.onMessage.addListener((message, sender) => {
  if (
    message &&
    message.type === 'scora-copyable' &&
    sender.tab &&
    typeof sender.tab.id === 'number'
  ) {
    chrome.action.setIcon({ tabId: sender.tab.id, path: ICON_BLUE }).catch(() => {});
  }
});
```

### 3.2. [popup.html](file:///C:/Users/yu-chan/data/projects/copy-schola-list/popup.html)
```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      width: max-content;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0;
      padding: 12px;
      background-color: #f8f9fa;
      color: #333;
    }
    .container {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .btn {
      padding: 10px 14px;
      background-color: #3498db;
      color: white;
      border: none;
      border-radius: 6px;
      font-size: 13px;
      font-weight: bold;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      white-space: nowrap;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
      transition: background-color 0.2s, transform 0.1s, opacity 0.2s;
    }
    .btn:hover:not(:disabled) {
      background-color: #2980b9;
    }
    .btn:active:not(:disabled) {
      transform: scale(0.98);
    }
    /* 対象外ページ（無効時）の見た目 */
    .btn:disabled {
      background-color: #bdc3c7;
      color: #ecf0f1;
      cursor: not-allowed;
      box-shadow: none;
      opacity: 0.7;
    }
    #status {
      font-size: 12px;
      text-align: center;
      font-weight: 500;
      transition: color 0.3s;
    }
    #status:empty {
      display: none;
    }
    .success {
      color: #27ae60;
    }
    .error {
      color: #e74c3c;
    }
  </style>
</head>
<body>
  <div class="container">
    <button id="copy-btn" class="btn" disabled>
      出席状況一覧をコピー
      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
    </button>
    <div id="status"></div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
```

### 3.3. [popup.js](file:///C:/Users/yu-chan/data/projects/copy-schola-list/popup.js)
```javascript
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
```
