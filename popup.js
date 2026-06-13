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
