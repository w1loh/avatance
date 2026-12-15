---
title: 拡張との通信
order: 5
---

# 拡張との通信

ブラウザの拡張「Avatance Connector」の権限と、アプリとの通信を説明します。使用方法は[拡張の接続](../guide/extension)に記載しています。

## 権限

| 権限 | 用途 |
|---|---|
| `downloads` | BOOTH からのダウンロードの完了の検知 |
| `storage` | 接続用のトークンと、未送信の情報の保存 |
| `https://booth.pm/*`、`https://*.booth.pm/*` | 商品ページとライブラリの読み取り、保管の状態の表示 |
| `https://booth.pximg.net/*` | 商品画像の取得 |
| `http://127.0.0.1/*` | アプリとの通信 |

対応するブラウザは Chrome 120 以降と、同等の Chromium 系のブラウザです。拡張の ID は `jpjpniionkjdeadbdiopgjabmdmodncf` に固定しています。

## 接続

```mermaid
sequenceDiagram
	accTitle: 拡張の接続
	participant U as 利用者
	participant E as 拡張
	participant A as アプリ
	U->>A: 接続用のコードを表示
	A->>A: 6桁のコードを生成
	U->>E: コードを入力
	E->>A: /ext/pair
	A->>A: コードと拡張の ID を照合
	A-->>E: トークン
	Note over E,A: 以後の通信はトークンで認証
```

<AppShot name="pair-code" alt="接続用のコードの表示" />

コードの有効期間は5分で入力は5回までです。アプリはトークンの SHA-256 のみを保存しています。接続できる拡張は1件で、再度接続すると以前のトークンは無効になります。

## 要求の形式

すべて `POST` と JSON を使用しています。次のヘッダーが必要です。

```http
POST /ext/download HTTP/1.1
Host: 127.0.0.1:47610
Origin: chrome-extension://jpjpniionkjdeadbdiopgjabmdmodncf
Authorization: Bearer <トークン>
Content-Type: application/json
X-Avatance-Protocol: 1
```

`X-Avatance-Protocol` は通信の形式のバージョンです。アプリと拡張の形式が異なる場合は `426` を返し、更新を案内します。

| パス | 内容 | 応答 |
|---|---|---|
| `/ext/pair` | `code` | `token` |
| `/ext/ping` | 接続の確認 | なし |
| `/ext/library` | 表示中の商品とファイルの ID | `files`、`wanted` |
| `/ext/register` | 商品名、ショップ名、画像 | `productId` |
| `/ext/details` | カテゴリ、タグ、バリエーション名、画像 | `wanted` |
| `/ext/download` | ファイルの ID、保存場所、商品 | `ok`、`wanted` |

`files` は、ファイルの ID と状態の組です。

| 状態 | 意味 |
|---|---|
| `owned` | 保管済み |
| `missing` | 未取得 |
| `new` | 以前の確認の後に追加されたファイル |

`wanted` はアプリが画像または詳細を未取得の商品の一覧です。拡張は一覧に含まれる商品の情報のみを送信しています。

## ダウンロードの検知

```mermaid
flowchart TD
	accTitle: ダウンロードの検知から登録まで
	D[ブラウザでダウンロードが完了] --> Q{{"BOOTH の商品の<br>ファイルか"}}
	Q -->|いいえ| N[処理なし]
	Q -->|はい| S["ファイルの ID と保存場所を<br>アプリに送信"]
	S --> C{{".avatance を含むか"}}
	C -->|含む| O[登録の確認画面]
	C -->|含まない| I[保管して「未整理」に追加]
	I --> W{{"商品の情報が<br>未取得か"}}
	W -->|未取得| P["商品の公開情報を<br>1回取得"]
```

拡張はファイルの内容を送信していません。通知された保存場所からアプリがファイルを読み取っています。

アプリが停止している場合は未送信の通知を500件まで拡張に保存し、次の接続時に送信します。

商品の公開情報は `https://booth.pm/ja/items/<ID>.json` から Cookie を送信せずに取得しています。取得はダウンロードした商品の情報が未取得の場合のみです。

ダウンロードの転送先の URL には一時的な署名が含まれるため保存していません。保存しているのはファイルの ID のみです。
