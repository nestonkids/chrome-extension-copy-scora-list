// ツールバーアイコンのコピー可否表示を制御する service worker。
//
// - 既定（manifest の default_icon）はグレー＝コピー不可。
// - 対象サイトの content script（detect.js）から「コピー可能」通知が来たタブだけ、
//   アイコンを青（有効）に切り替える。
// - ページ遷移開始（status: 'loading'）時にグレーへリセットし、古い「青」が残らないようにする。
//   ※ changeInfo.status は "tabs" 権限なしで参照できるため、追加権限は不要。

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
