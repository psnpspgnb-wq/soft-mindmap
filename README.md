# Soft Mind

仕事の思考整理からタスク化までを、スマートフォンとWindows 11で同じ感覚でできるマインドマップPWA。

- シンプルモードで速く書き出し、詳細モードで担当・期日・進捗を見える化
- ダッシュボードで完了率、期限切れ、担当者別・枝別の進捗を可視化
- AI用Markdown / JSONコピーで、任意のAIへ分析・次工程を渡せる
- データは端末内保存（IndexedDB）。外部送信なし
- UIはソフトUI（陶器のような面、二重影、コーラルは選択中だけ）

要件は [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)、デザイン方針は [docs/DESIGN.md](docs/DESIGN.md)、
エンジン判断は [docs/ENGINE.md](docs/ENGINE.md) を参照。開発はGitHub Issueで管理する。

## v0.1.1
全体表示の収まり、詳細モードのバッジ重なり、狭幅の横はみ出しを修正。バージョン表示を常時表示。

## v0.1.0（MVP）
ビルドなしの静的PWA（`index.html` + `styles.css` + `app.js`）。外部依存なしでオフライン動作。
マップ一覧／テンプレート、ノード編集（キーボード・タッチ・ドラッグ付け替え）、シンプル／詳細モード、
タスク化とダッシュボード、箇条書き⇄マップ、AI用Markdown／JSONコピー、各種出力、自動整理、ダークモード。

テスト: `node tests/run-tests.js`
