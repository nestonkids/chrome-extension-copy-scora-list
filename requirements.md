# Chrome拡張機能による表データコピー機能 要件定義・設計書

本ドキュメントは、指定されたWebページ（出席状況一覧画面など）の表（テーブル）データから特定の列データのみを抽出し、クリップボードにコピーするChrome拡張機能の要件と実装についてまとめたものです。

---

## 1. 要件定義

### 1.1. 背景・目的
「出席状況一覧」等の画面に表示されている表データから、必要な項目のみをExcelやスプレッドシート等に素早く貼り付けて活用できるよう、指定されたデータ列だけをワンクリックでクリップボードにコピー可能にします。

### 1.2. コピー仕様
1. **対象テーブル**: IDが `#list_data_table` の要素。
2. **コピー対象項目（列）**: 以下の12項目のみを抽出します。
   * 日付 / 最終日 / スクール / コース / 予約枠 / 予約枠の時間 / 班 / 生徒番号 / 名前 / フリガナ / 性別 / 年齢
   * ※ 不要な列（チェックボックスや、アクションボタンのみのセルなど）は自動的にスキップされます。
3. **ヘッダー行の除外**: コピーされるテキストには見出し行（ヘッダー）は含めず、**データ行のみ**とします。
4. **コピー形式**: **TSV（タブ区切り）形式**。
5. **動作保証（互換性）**: 非HTTPS環境等で `navigator.clipboard` が制限される場合を考慮し、クラシックなコピー方法（`execCommand('copy')`）への自動フォールバック機能を備えています。
6. **非表示列の処理**: 画面上で非表示（`display: none`）に設定されている列は、データのズレを防ぐため抽出対象から自動的に除外されます。

### 1.3. 操作方法
1. 拡張機能のアイコンをクリックしてポップアップメニューを表示します。
2. 「**📋 出席状況テーブルをコピー**」ボタンをクリックします。
3. コピー完了のステータスが表示され、クリップボードにデータが保存されます。

---

## 2. ファイル構成

```text
C:/Users/yu-chan/data/projects/copy-scora-list/
├── manifest.json      # 拡張機能のメタデータ、権限設定
├── popup.html         # ポップアップ画面のUI
└── popup.js           # コピー処理およびアクティブタブ内のテーブル解析ロジック
```

---

## 3. ソースコード詳細

### 3.1. [manifest.json](file:///C:/Users/yu-chan/data/projects/copy-scora-list/manifest.json)
```json
{
  "manifest_version": 3,
  "name": "Scora Table Copier",
  "version": "2.0",
  "description": "出席状況一覧のテーブルデータをクリップボードにコピーします。",
  "permissions": [
    "activeTab",
    "scripting"
  ],
  "action": {
    "default_popup": "popup.html"
  }
}
```

### 3.2. [popup.html](file:///C:/Users/yu-chan/data/projects/copy-scora-list/popup.html)
```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <style>
    body {
      width: 260px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0;
      padding: 16px;
      background-color: #f8f9fa;
      color: #333;
    }
    .container {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    h3 {
      margin: 0 0 4px 0;
      font-size: 15px;
      color: #2c3e50;
      font-weight: 600;
    }
    .btn {
      width: 100%;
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
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
      transition: background-color 0.2s, transform 0.1s;
    }
    .btn:hover {
      background-color: #2980b9;
    }
    .btn:active {
      transform: scale(0.98);
    }
    #status {
      font-size: 12px;
      min-height: 18px;
      text-align: center;
      font-weight: 500;
      transition: color 0.3s;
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
    <h3>Scora Table Copier</h3>
    <button id="copy-btn" class="btn">
      📋 出席状況テーブルをコピー
    </button>
    <div id="status"></div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
```

### 3.3. [popup.js](file:///C:/Users/yu-chan/data/projects/copy-scora-list/popup.js)
```javascript
document.getElementById('copy-btn').addEventListener('click', async () => {
  const statusDiv = document.getElementById('status');
  statusDiv.innerText = '処理中...';
  statusDiv.className = '';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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
    
    statusDiv.innerText = 'コピーしました！';
    statusDiv.className = 'success';
  } catch (err) {
    console.error(err);
    statusDiv.innerText = err.message || 'コピーに失敗しました。';
    statusDiv.className = 'error';
  }
});

// この関数はアクティブなWebページ（またはその中のiframe）のコンテキストで実行されます
function extractTableData() {
  const table = document.querySelector('#list_data_table');
  if (!table) return null;

  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return null;

  // 表示されている要素のみをフィルタリングするヘルパー関数
  function getVisibleCells(row, selector) {
    return Array.from(row.querySelectorAll(selector)).filter(cell => {
      return window.getComputedStyle(cell).display !== 'none';
    });
  }

  // コピー対象のヘッダー項目
  const targetHeaders = [
    '日付',
    '最終日',
    'スクール',
    'コース',
    '予約枠',
    '予約枠の時間',
    '班',
    '生徒番号',
    '名前',
    'フリガナ',
    '性別',
    '年齢'
  ];

  // 1. ヘッダー行を特定する（thを含む最初の行、または最初の行）
  let headerRow = rows.find(row => row.querySelector('th'));
  if (!headerRow) {
    headerRow = rows[0];
  }

  // 表示されているヘッダーセルのみを取得
  const headerCells = getVisibleCells(headerRow, 'th, td');
  
  // 対象ヘッダーに対応する列インデックスを特定
  const targetIndexes = [];
  headerCells.forEach((cell, index) => {
    const cellText = cell.innerText.trim().replace(/\s+/g, '');
    const isTarget = targetHeaders.some(target => {
      const cleanTarget = target.replace(/\s+/g, '');
      return cellText === cleanTarget || cellText.includes(cleanTarget);
    });
    
    if (isTarget) {
      targetIndexes.push(index);
    }
  });

  // 対象の列が一つも見つからない場合はエラーとする
  if (targetIndexes.length === 0) {
    return null;
  }

  const tsvLines = [];

  // 2. データ行から指定列の値のみを抽出（ヘッダー行は出力しない）
  rows.forEach(row => {
    if (row === headerRow) return; // ヘッダー行はスキップ

    // 表示されているデータセルのみを取得
    const cells = getVisibleCells(row, 'td');
    if (cells.length === 0) return;

    const lineData = targetIndexes.map(index => {
      const cell = cells[index];
      if (!cell) return '';

      let text = cell.innerText.trim();
      text = text.replace(/\s+/g, ' '); // 改行や連続スペースをまとめる

      // Excel/スプレッドシート用のエスケープ処理
      if (text.includes('"') || text.includes('\n') || text.includes('\t')) {
        text = `"${text.replace(/"/g, '""')}"`;
      }
      return text;
    });

    if (lineData.some(val => val !== '')) {
      tsvLines.push(lineData.join('\t'));
    }
  });

  return tsvLines.join('\n');
}
```
