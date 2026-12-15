---
title: 署名と検証
order: 3
---

# 署名と検証

配布インデックスの署名、取得、検証の処理を説明します。仕組みの概要は[署名、index.json、.avatance の関係](../seller/trust)に記載しています。

## 署名の方式

| 項目 | 値 |
|---|---|
| 方式 | ML-DSA-65（FIPS 204） |
| 公開鍵 | SPKI DER、1,974バイト |
| 署名 | 3,309バイト |
| 署名の対象 | `payload` の文字列の UTF-8 のバイト列 |
| 事前のハッシュ化、コンテキスト | なし |
| 公開鍵の短縮表示 | SPKI DER の SHA-256 の先頭32桁 |

ML-DSA は、量子計算機による攻撃への耐性を目的として標準化された方式です。

署名の対象は JSON を解析する前の文字列です。項目の順序や空白を変更すると署名が一致しないため、JSON の正規化は使用していません。

```mermaid
flowchart TD
	accTitle: 署名の作成と検証
	subgraph S[販売者]
		J[更新情報] -->|JSON 文字列に変換| P[payload]
		P --> SG[秘密鍵で署名]
	end
	subgraph I[index.json]
		IP[payload]
		IS[signature]
	end
	P --> IP
	SG --> IS
	subgraph B[購入者]
		V{{"登録済みの<br>公開鍵で検証"}}
		V -->|一致| R[payload を解析]
		V -->|不一致| X[破棄]
	end
	IP --> V
	IS --> V
```

`alg` は参考用の項目です。検証の方式は登録済みの公開鍵の先頭の `ml-dsa-65:` から決定しています。`index.json` の記載で方式を変更することはできません。

## 取得

| 項目 | 値 |
|---|---|
| 時期 | 登録時、最後の取得から24時間の経過後、「更新を確認」の実行時 |
| 同時の取得 | 4件まで |
| 転送 | 5回まで。すべて `https://` |
| 制限時間 | 20秒 |
| 容量 | `index.json` は8MiB、`thumbnail.webp` は512KiB |
| User-Agent | `Avatance` |

アプリは起動の1秒後と、以後1時間ごとに対象の有無を確認しています。

`Content-Type` は検査していません。認証が必要な URL には対応していません。

## 検証の順序

いずれかの検査に失敗した時点で処理を中止し、取得済みの内容を維持します。

1. `index.json` の形式
2. 登録済みの公開鍵による署名
3. `type` と `schemaVersion`
4. `payload` の形式
5. `packageId` と登録済みの値の一致
6. `indexUrl` と登録済みの値の一致
7. `sequence` が、前回の値以上であること
8. `movedTo` がある場合は、移転先の検証
9. 確認済みのバージョンの SHA-256 の一致

署名の検証が完了するまで `payload` の内容は使用していません。

### sequence

`sequence` は以前の `index.json` への差し戻しを防止する番号です。書き出しの際に次の3つの最大値を使用しています。

- 現在の時刻（ミリ秒）
- 前回の値に1を加えた値
- 出力先にある `index.json` の値に1を加えた値

PC を移行した場合や、時計が遅れている場合も値は減少しません。

### movedTo

公開先を移転する場合に以前の URL の `index.json` に記載します。移転先の `index.json` が次の条件を満たす場合にのみ、登録済みの URL を変更します。

- 同じ公開鍵で検証が可能
- `packageId` が同一
- `indexUrl` が `movedTo` と一致
- `sequence` が、移転元の値以上

移転情報の署名には書き出しの時点の鍵を使用しています。

### 公開済みのバージョン

一度確認したバージョンのファイルの SHA-256 が変更された場合は、そのバージョンの提供を停止します。ほかのバージョンは使用できます。

`versions` から削除されたバージョンは「配布終了」として扱っています。ALCOM には `vrc-get.yanked` を付けて提供し、導入済みのプロジェクトの復元には引き続き対応しています。

## .avatance の登録

```mermaid
flowchart TD
	accTitle: .avatance の受信から登録まで
	F["ドロップ、ダブルクリック、<br>拡張による検知"] --> C{{登録済みの<br>パッケージ ID か}}
	C -->|未登録| N[登録の確認画面]
	C -->|鍵と URL が同一| E[処理を終了]
	C -->|URL のみ異なる| U[URL の変更の確認画面]
	C -->|鍵が異なる| K[警告を表示]
	N --> A{{承認}}
	U --> A
	K --> A
	A -->|承認| G[index.json を検証して登録]
	A -->|拒否| Z[破棄]
```

自動では登録していません。次のパッケージ ID は偽物の混入を防ぐために登録を拒否しています。

- `com.vrchat.` または `com.unity.` で始まる ID
- `local.avatance.` で始まる ID
- VCC・ALCOM に登録済みのほかのリポジトリにあるパッケージと同じ ID

承認により公開鍵を置き換えた場合、`sequence` は比較していません。

## 秘密鍵の保管

秘密鍵は Windows のデータ保護機能（DPAPI）で暗号化し、データベースに保存しています。復号できるのは同じ PC の同じ Windows ユーザーのみです。ただし、同じユーザーの権限で動作する不正なプログラムからは保護できません。

バックアップの形式は[.avatance-key](./format#.avatance-key)に記載しています。

## 外部のツールでの検証

配布インデックスは Avatance を使用せずに検証できます。動作の確認には署名済みの実例を使用してください。

- <FileLink path="/examples/outfit.avatance" />
- <FileLink path="/examples/index.json" />

### Node.js

Node.js 25 で動作を確認しています。追加のライブラリは不要です。

```js
import { createPublicKey, verify } from "node:crypto"
import { readFileSync } from "node:fs"

const card = JSON.parse(readFileSync("outfit.avatance", "utf8"))
const { payload, signature } = JSON.parse(readFileSync("index.json", "utf8"))

const [alg, der] = card.publicKey.split(":")
const key = createPublicKey({ key: Buffer.from(der, "base64"), format: "der", type: "spki" })
if (alg !== "ml-dsa-65" || key.asymmetricKeyType !== alg) throw new Error("公開鍵の種類が不正")
if (!verify(null, Buffer.from(payload), key, Buffer.from(signature, "base64"))) throw new Error("署名が不一致")

const index = JSON.parse(payload)
if (index.packageId !== card.packageId || index.indexUrl !== card.indexUrl) throw new Error("対象が不一致")
console.log(index.name, index.versions.map((v) => v.version))
```

### OpenSSL

OpenSSL 3.5 で動作を確認しています。初めに次の `extract.mjs` を Node.js で実行し、公開鍵、署名の対象、署名を別のファイルに保存します。

```js
import { readFileSync, writeFileSync } from "node:fs"

const card = JSON.parse(readFileSync("outfit.avatance", "utf8"))
const { payload, signature } = JSON.parse(readFileSync("index.json", "utf8"))
writeFileSync("public.der", Buffer.from(card.publicKey.split(":")[1], "base64"))
writeFileSync("payload.json", payload)
writeFileSync("signature.bin", Buffer.from(signature, "base64"))
```

```sh
node extract.mjs
openssl pkeyutl -verify -pubin -keyform DER -inkey public.der -rawin -in payload.json -sigfile signature.bin
```

検証に成功すると、`Signature Verified Successfully` と表示します。`payload.json` を編集した場合や、末尾に改行を加えた場合は失敗します。

この例で確認できるのは署名と対象の一致のみです。`sequence` の比較には前回の値の記録が必要です。
