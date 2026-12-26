<img src="apps/desktop/public/icon.svg" alt="" width="96">

# Avatance（アバタンス）

BOOTH などで購入した VRChat 向け素材を管理し、ALCOM から導入可能にする Windows 用アプリです。
BOOTH、VRChat、ALCOM の公式製品ではありません。

## 機能

- ZIP と unitypackage の保管、フォルダ（お気に入りを含む）・タグ・対応アバターによる分類
- 素材を ALCOM 用パッケージに変換し、PC 内のリポジトリとして提供
- 販売者が公開する「配布インデックス」による更新確認と、ALCOM からの取得
- 手持ちの素材の一括登録と、複数の商品の分類・ALCOM への連携の一括変更
- Unity のプロジェクトに導入済みの商品とバージョンの照合と、`Assets` への導入
- ブラウザ拡張による、BOOTH で開いた商品とダウンロードの登録

配布インデックスがない商品は更新の自動確認が不可能です。最終確認日の一覧から購入先のページを開いて確認してください。

## 導入

### 1. アプリ

開発版の起動には Bun 1.5、Node.js 24 以降、pnpm が必要です。サーバーは Bun で動作し、Node.js は pnpm やテストなどの開発用の道具だけに使用します。

```
pnpm install
pnpm build
pnpm --filter @avatance/desktop start
```

起動後、ブラウザで http://127.0.0.1:47610 を開いてください。

### 2. ブラウザ拡張（Chrome 系）

1. `chrome://extensions` で「デベロッパー モード」を有効化
2. 「パッケージ化されていない拡張機能を読み込む」で `apps/extension/.output/chrome-mv3` を指定
3. アプリの「設定」の「ブラウザの拡張」でコードを表示し、拡張のアイコンから入力

### 3. ALCOM

アプリの「設定」の「ALCOM」で「ALCOM に追加」を選択してください。初回のみ必要です。

ALCOM では「ショップ名 | 商品名」と表示されます。同じ画面で特定のショップを独立したリポジトリとして分割することも可能です。

## 使用方法

1. ファイルを画面にドロップ、または拡張の導入済みブラウザで BOOTH からダウンロード
2. 「未整理」に追加されたファイルの「リリースを作成」で商品、バージョン、対象ファイルを確認して確定
3. 商品の「ALCOM に連携」を有効化
4. ALCOM でプロジェクトに導入

手持ちの素材は素材を含むフォルダのドロップにより一括登録が可能です。

定義ファイル（`asmdef`）のないプログラムを含む素材や、`Assets` への配置が前提の素材は ALCOM への連携が不可能です。商品の「バージョン」から `Assets` に導入してください。導入先を Unity で開いている場合は「Unity に導入」、終了済みの場合は「プロジェクトに導入」を使用してください。

## 注意事項

- 導入後のパッケージ内を直接編集した場合、更新時に変更は失われます。編集対象は `Assets` に複製してください。
- 同じ素材が `Assets` に導入済みの場合、GUID が衝突します。事前に削除してください。
- プロジェクトを別の PC へ移動する場合は、`Packages` 内の展開済みファイルも含めて移動してください。
- アプリの削除後も導入済みのプロジェクトは動作しますが、新規導入と更新は不可能です。
- 変換したパッケージは本人の PC 内での使用に限り、各商品の利用規約に従ってください。

## 拡張の動作範囲

- 読み取り対象は利用者自身が開いた BOOTH の商品ページとライブラリ、およびダウンロードした商品の公開情報です。公開情報は未取得の場合に限り、ダウンロードの完了時に1回取得します。巡回、自動クリック、一括ダウンロードは行っていません。
- 商品名、ショップ名、商品画像、カテゴリ、タグを読み取り、ダウンロードしたファイルの登録時に自動で入力します。読み取った内容の送信先は同じ PC の Avatance のみです。
- Cookie とパスワードは扱っていません。
- 送信先は PC 内の Avatance のみです。

## 販売者向け

設定の「販売者の機能を使用」を有効にし、「販売者」画面で署名付きの配布インデックスを作成してください。GitHub Pages などで公開し、`.avatance` ファイルを ZIP で BOOTH の商品に追加してください。公開対象は商品名、バージョン、BOOTH のファイル ID、ハッシュ値などの更新情報のみで、商品ファイルは含まれていません。購入者は BOOTH で購入済みのファイルだけを取得可能です。

更新情報は ML-DSA-65 で署名し、購入者側では `.avatance` に含まれる公開鍵で検証しています。手順は `site/docs/seller/index.md`、公開先ごとの手順は `site/docs/seller/deploy.md`、署名の仕組みは `site/docs/seller/trust.md`、ファイルの形式と内部の仕様は `site/docs/spec/` に記載しています。

## 開発

```
pnpm dev                              画面とサーバー
pnpm dev:extension                    拡張
pnpm test                             テスト
pnpm typecheck                        型検査
pnpm lint                             静的検査（oxlint）
pnpm format                           コードの整形（oxfmt）
pnpm --filter @avatance/desktop package  インストーラーの作成（Rust が必要）
pnpm --filter @avatance/desktop shots    サイトの画面写真の撮影（ビルド済みのアプリと Edge が必要）
pnpm site:dev                         紹介ページとドキュメント
pnpm site:build                       紹介ページとドキュメントのビルド
```

紹介ページとドキュメントは `site/docs` にあります。画面写真は架空の商品で撮影し、`site/docs/public/shots` に保存します。名前を指定すると、その写真だけを撮り直します（例: `pnpm --filter @avatance/desktop shots install-multi`）。`guide`、`seller`、`reference` に Markdown を追加すると、`title` と `order` から目次を生成します。

## 非公式のアプリ

Avatance は個人が開発している非公式のアプリです。ALCOM、VRChat とは一切関係がありません。ALCOM および vrc-get の開発者、VRChat Inc.、ピクシブ株式会社、Unity Technologies による承認、提携、支援を受けたものではありません。各名称は各権利者の商標または登録商標です。

## ライセンス

MIT

使用ライブラリと素材のライセンスはアプリの「About」に表示しています。モデルの動きには [Quaternius](https://quaternius.com) の [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) と [Universal Animation Library 2](https://quaternius.com/packs/universalanimationlibrary2.html)（CC0 1.0）を使用しています。
