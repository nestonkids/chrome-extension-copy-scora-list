// 対象サイト（buscatch.net の /sc/admin/ 配下）でのみ実行される content script。
// 出席状況一覧テーブル（#list_data_table）があれば、background に「コピー可能」を通知し、
// ツールバーアイコンを有効（青）にしてもらう。テーブルが無いページでは何もしない
// （= background 側の既定グレーアイコンのまま）。
(function () {
  if (document.querySelector('#list_data_table')) {
    chrome.runtime.sendMessage({ type: 'scora-copyable' });
  }
})();
