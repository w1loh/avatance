---
title: データの保存
order: 6
---

# データの保存

保存先の構成と、データベースの内容を説明します。

## 保存先の構成

```
%LOCALAPPDATA%\Avatance
├─ library.sqlite                 商品、リリース、設定
├─ blobs\                         追加した元のファイル
│  └─ 3f\3fa9…                    ファイル名は SHA-256
├─ built\<ID>.zip                 Packages 導入用に生成したパッケージ
├─ thumbnails\                    商品の画像
├─ backups\
│  ├─ library-2026-12-15.sqlite   データベースの複製（5世代）
│  ├─ library-…-update.sqlite     データの形式を更新する直前の複製（3世代）
│  ├─ library-…-restore.sqlite    復元の直前の複製（3世代）
│  └─ projects\                   上書き、削除したプロジェクトのファイル
├─ tmp\                           処理中のファイル
└─ config.json                    保存先を変更した場合の場所
```

<AppShot name="general" alt="「設定」の「一般」。保存先と使用中の容量を表示" />

元のファイルは SHA-256 を名前として保存しています。同じ内容のファイルを複数回追加しても保存は1件です。元のファイル名はデータベースに記録しています。

`built` は、`blobs` とデータベースから再生成が可能です。

## データベース

SQLite を WAL 形式で使用しています。構造のバージョンは `user_version` に記録し、起動時に順に更新しています。新しいバージョンの Avatance で作成したデータは以前のバージョンでは開けません。

### 商品とファイル

```mermaid
erDiagram
	accTitle: 商品とファイルの関係
	folders ||--o{ products : "分類"
	categories ||--o{ products : "種類"
	products }o--o{ tags : "product_tags"
	products ||--o{ packages : "単位"
	packages }o--o{ avatars : "package_avatars"
	packages ||--o{ releases : "バージョン"
	releases ||--o{ release_files : "使用"
	source_files ||--o{ release_files : "参照"
	source_files ||--o{ asset_index : "内容の一覧"
```

| 表 | 内容 |
|---|---|
| `products` | 商品。`kind` は、手動管理の `manual` と、配布インデックスの `indexed` |
| `packages` | VCC・ALCOM での1件に相当する単位。対応アバター別に分ける場合は、1つの商品に複数 |
| `releases` | バージョン。下書きは `draft`、確定済みは `finalized` |
| `source_files` | 追加したファイルの名前、容量、検査の結果 |
| `booth_files` | BOOTH のファイルの ID と、保管済みのファイルの対応 |
| `asset_index` | unitypackage の中の GUID、配置先、SHA-256。プロジェクトとの照合に使用 |
| `projects`、`project_files` | プロジェクトの場所と、ファイルごとの大きさ、更新日時、SHA-256 |
| `project_assets` | 照合で商品のものと判定したファイルの GUID と状態。削除と参照の確認に使用 |
| `project_items` | プロジェクトごとの導入済みのパッケージと導入方法。商品の導入先の表示に使用 |
| `revisions` | 種類ごとの変更の回数。画面の再取得の判定に使用 |
| `shop_repositories` | VCC・ALCOM 用のリポジトリの、ショップ別の分割 |
| `settings` | 設定、VCC・ALCOM 用のトークン、拡張のトークンの SHA-256 |

### 配布インデックス

| 表 | 内容 |
|---|---|
| `offers` | 登録の確認待ちの `.avatance` |
| `indexes` | 登録済みの公開鍵、URL、最後の `sequence`、取得の結果 |
| `index_releases` | バージョンごとの内容。停止の理由と、配布終了の状態を含む |

### 販売者

```mermaid
erDiagram
	accTitle: 販売者の表の関係
	seller_keys |o--o{ seller_items : "商品の鍵"
	seller_keys |o--o{ seller_variants : "個別の鍵"
	seller_items ||--o{ seller_variants : "バリエーション"
	seller_variants ||--o{ seller_versions : "バージョン"
```

| 表 | 内容 |
|---|---|
| `seller_keys` | 公開鍵と、DPAPI で暗号化した秘密鍵 |
| `seller_items` | 商品名、種類、推奨タグ、画像、使用する鍵 |
| `seller_variants` | パッケージ ID、公開 URL、最後に書き出した内容と `sequence` |
| `seller_versions` | 下書き（`draft`）、公開用（`published`）、配布終了（`withdrawn`） |
| `seller_images` | 商品の画像 |

署名に使用する鍵は、バリエーション、商品、ショップの順に探して最初に見つかったものを使用しています。

## バックアップと移行

データベースはアプリの起動中に1日1回複製し、5世代を保持しています。データの形式を更新する直前と、復元の直前にも複製し、それぞれ3世代を保持しています。素材のファイルは複製していません。

「設定」の「その他」の[ライブラリの復元](../guide/organize#ライブラリの復元)では、複製を現在の形式に更新してから差し替えます。`settings`、販売者の表、登録済みの `indexes` と `index_releases` は現在の内容を引き継ぎます。複製の後に追加したファイルは `source_files` に残し、未整理に表示します。

別の PC に移行する場合は Avatance の終了後に保存先のフォルダ全体を複製してください。秘密鍵は DPAPI で暗号化しているため、複製しても別の PC では使用できません。販売者の鍵は[バックアップの読み込み](../seller/#別の-pc-への移行)で移行してください。

## 他のアプリのデータ

| 対象 | 操作 |
|---|---|
| VCC・ALCOM のプロジェクトとリポジトリの一覧 | 読み取りのみ |
| プロジェクトの `Packages` | 読み取りのみ |
| プロジェクトの `Assets` | 導入、更新、再導入、削除の実行時のみ書き込み。上書き、削除するファイルは `backups\projects` に複製 |
| Unity Hub の設定ファイル | 読み取りのみ。「Unity で開く」で使用 |
| ダウンロードフォルダ | 設定を有効にした場合のみ、登録済みのファイルを削除 |

プロジェクトの中に Avatance 用の管理ファイルは作成していません。
