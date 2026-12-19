---
title: ファイルの形式
order: 2
---

# ファイルの形式

配布インデックスで使用するファイルの項目を説明します。ファイルは「販売者」の画面で自動生成しています。`index.json` には署名が必要なため、直接の編集はできません。

| ファイル | 形式 | JSON Schema |
|---|---|---|
| `.avatance` | JSON、または `.avatance` を1件だけ含む ZIP | <FileLink path="/schemas/avatance.schema.json" /> |
| `index.json` | JSON | <FileLink path="/schemas/envelope.schema.json" /> |
| `index.json` の `payload` | JSON を文字列にしたもの | <FileLink path="/schemas/payload.schema.json" /> |
| `.avatance-key` | JSON | <FileLink path="/schemas/key.schema.json" /> |
| `thumbnail.webp` | WebP | なし |

署名済みの実例も公開しています。内容は架空の商品です。

- <FileLink path="/examples/outfit.avatance" />
- <FileLink path="/examples/index.json" />

## ファイルの関係

```mermaid
flowchart LR
	accTitle: ファイルの項目の対応
	subgraph C[".avatance"]
		C1[packageId]
		C2[indexUrl]
		C3[publicKey]
	end
	subgraph I["index.json"]
		I3[signature]
		subgraph P[payload]
			I1[packageId]
			I2[indexUrl]
			F["files[].sha256"]
		end
	end
	Z[BOOTH の ZIP]
	C1 ---|一致| I1
	C2 ---|一致| I2
	C3 ---|検証| I3
	F ---|一致| Z
```

## .avatance

BOOTH の商品に追加するファイルです。購入者の Avatance はこのファイルの公開鍵と URL を登録します。

```json
{
  "type": "avatance",
  "schemaVersion": 1,
  "packageId": "com.example.shop.outfit.standard",
  "name": "衣装 通常版",
  "author": "作者名",
  "indexUrl": "https://example.github.io/shop/outfit/standard/index.json",
  "publicKey": "ml-dsa-65:…"
}
```

公開鍵は SPKI 形式を Base64 で表記したものです。BOOTH には `.avatance` を直接登録できないため、`.avatance` を1件だけ格納した ZIP を使用しています。

| 項目 | 内容 |
|---|---|
| `type` | `avatance` に固定 |
| `schemaVersion` | 形式のバージョン。現在は `1` |
| `packageId` | 商品を識別する名前。半角の英小文字、数字、`-`、`_` を `.` で区切ったもの。214文字まで |
| `name` | 確認画面に表示する商品名。300文字まで |
| `author` | 確認画面に表示する作者名。200文字まで。空欄も可能 |
| `indexUrl` | `index.json` の URL。`https://` のみ。認証情報と `#` 以降は使用不可 |
| `publicKey` | `ml-dsa-65:` と、公開鍵の SPKI DER の Base64 |

容量の上限は `.avatance` と ZIP のいずれも64KiBです。ZIP に含まれる `__MACOSX` フォルダは無視しています。

`schemaVersion` が対応する値より大きい場合は、Avatance の更新を案内します。

::: details JSON Schema
<<< @/public/schemas/avatance.schema.json
:::

## index.json

1つのバリエーションにつき1つの `index.json` を使用しています。

```json
{
  "alg": "ml-dsa-65",
  "payload": "{\"type\":\"avatance-index\", …}",
  "signature": "…"
}
```

| 項目 | 内容 |
|---|---|
| `alg` | 署名の方式。参考用の項目で検証には使用しない |
| `payload` | 更新情報の JSON を文字列にしたもの。5,000,000文字まで |
| `signature` | 署名の Base64 |

### payload

`payload` は、次の内容を文字列にしたものです。署名の対象はこの文字列の UTF-8 のバイト列です。

```json
{
  "type": "avatance-index",
  "schemaVersion": 1,
  "packageId": "com.example.shop.outfit.standard",
  "indexUrl": "https://example.github.io/shop/outfit/standard/index.json",
  "sequence": 1797244486000,
  "issuedAt": "2026-12-14T00:00:00.000Z",
  "name": "衣装 通常版",
  "author": "作者名",
  "product": "衣装",
  "variation": "通常版",
  "details": {
    "itemId": "1234567",
    "category": "衣装",
    "tags": ["冬服"],
    "avatars": ["対応アバターの名前"],
    "adult": false,
    "thumbnail": "…"
  },
  "versions": [
    {
      "version": "1.0.0",
      "description": "更新内容",
      "unity": "2022.3",
      "dependencies": {},
      "files": [
        { "url": "https://booth.pm/downloadables/1234567", "filename": "outfit.zip", "sha256": "…" }
      ]
    }
  ]
}
```

| 項目 | 必須 | 内容 |
|---|---|---|
| `type` | 必須 | `avatance-index` に固定 |
| `schemaVersion` | 必須 | 形式のバージョン。現在は `1` |
| `packageId`、`indexUrl` | 必須 | 登録済みの値と異なる場合は内容を適用しない |
| `sequence` | 必須 | 書き出しのたびに増加する値。確認済みの値より小さい場合は、内容を適用しない |
| `issuedAt` | 必須 | 書き出した日時（UTC） |
| `movedTo` | 任意 | 公開先を移転した場合の新しい URL |
| `name`、`author` | 必須 | 購入者に表示する商品名と作者名 |
| `product`、`variation` | 任意 | 商品とバリエーションの名前。販売者が別の PC で復元する場合に使用 |
| `details` | 任意 | 購入者の画面での分類の初期値 |
| `versions` | 必須 | バージョンの一覧。2,000件まで。番号の重複は不可 |

#### details

| 項目 | 内容 |
|---|---|
| `itemId` | BOOTH の商品番号 |
| `category` | 種類 |
| `tags` | 推奨タグ。50件まで |
| `avatars` | 対応アバター。200件まで |
| `adult` | R-18 の商品の場合は `true` |
| `thumbnail` | `thumbnail.webp` の SHA-256 |

#### versions

| 項目 | 必須 | 内容 |
|---|---|---|
| `version` | 必須 | [Semantic Versioning](https://semver.org/lang/ja/) の形式 |
| `description` | 必須 | 更新内容。5,000文字まで。空欄も可能 |
| `unity` | 必須 | 対応する Unity のバージョン |
| `dependencies` | 必須 | 依存パッケージの名前と、バージョンの範囲 |
| `placement` | 任意 | Unity での配置先。`packages`（Packages 導入推奨）、`assets`（Assets 導入推奨）、`assets-only`（Assets 導入。Packages 導入を使用しない）のいずれか。省略時は指定なし |
| `fingerprint` | 任意 | 素材の照合用のブルームフィルタ。[後述](#fingerprint) |
| `license` | 任意 | このバージョンの利用規約。[後述](#license) |
| `files` | 必須 | 商品のファイル。1件から50件まで |
| `files[].url` | 必須 | `https://booth.pm/downloadables/` と数字のみで構成する URL |
| `files[].filename` | 必須 | 表示用のファイル名 |
| `files[].sha256` | 必須 | ファイルの SHA-256。半角の小文字 |

1つのバージョンに複数のファイルを指定できます。購入者の PC ではすべてのファイルのハッシュ値を照合し、1つのパッケージに組み立てます。`placement` が `assets-only` の場合は組み立てず、ファイルを個別に保管します。1つでも不足または不一致の場合は、導入を中止します。

### license

[VN3 ライセンス](https://www.vn3.org/)の個別条件です。バージョンごとに全体を記載し、ほかのバージョンへの参照はしません。購入者の Avatance はバージョンの一覧と商品の詳細に参考として表示します。正式な内容は販売者が配布する本文です。

| 項目 | 必須 | 内容 |
|---|---|---|
| `kind` | 必須 | `vn3` に固定 |
| `base` | 必須 | 準拠する VN3 ライセンスのバージョン。例: `1.10` |
| `version` | 任意 | 販売者の利用規約のバージョン |
| `terms` | 必須 | 個別条件の A〜W。キーは項目の記号 |
| `special` | 任意 | 特記事項（X）。2,000文字まで。ほかのすべての条件より優先 |
| `document` | 任意 | 本文の PDF の場所。`sha256` は配布するファイル、`path` はその ZIP の中の場所で、拡張子は `.pdf`。unitypackage の中にある場合は `package` に unitypackage の場所（配布するファイルそのものなら空文字）、`path` に unitypackage の中の場所。PDF のファイルそのものを配布する場合は `path` を省略 |

`terms` の各項目は `level` と `text` を持ちます。`text` は本文の記載のとおりの文言です。`level` は表示の色分けに使用します。

| `level` | 意味 |
|---|---|
| `allow` | 許可 |
| `limited` | 条件付きで許可 |
| `ask` | 権利者への問い合わせが必要 |
| `deny` | 不許可 |

### fingerprint

バージョンに含まれる素材のブルームフィルタです。購入者の PC で、プロジェクトに導入された素材のバージョンを判定するために使用しています。Avatance は書き出しのときに unitypackage の中身から自動で作成しています。

| 項目 | 内容 |
| --- | --- |
| `count` | 素材の数 |
| `hashes` | 1つの値につき立てるビットの数 |
| `data` | ビット列。Base64 |

ファイル名とパスは含まれていないため、フィルタからファイル構成は分かりません。照合できるのは、同じ素材を持っている場合だけです。素材ごとに次の2つの値を登録しています。

| 値 | 用途 |
| --- | --- |
| `g`、`packageId`、`<GUID> <内容の SHA-256>` を改行でつないだ文字列 | `.meta` の GUID と内容での照合 |
| `c`、`packageId`、`<内容の SHA-256>` を改行でつないだ文字列 | `.meta` が失われた素材の照合 |

GUID と SHA-256 は半角の小文字です。各値の SHA-256 の先頭8バイトを、リトルエンディアンの32ビット整数 a と b として読みます。b は奇数にします。`i` が0から `hashes - 1` までのそれぞれについて、`(a + i × b) mod ビット数` の位置のビットを立てています。ビットは各バイトの下位から数えます。

Avatance の書き出しでは、ビット数を値の数の12倍以上にして `hashes` を8にしています。手持ちにない値を誤って一致と判定する確率は約0.3%です。購入者の Avatance は、手持ちにないバージョンについてプロジェクトの素材をこのフィルタで照合しています。一致した素材の最も多いバージョンを、導入されているバージョンとして表示します。

## thumbnail.webp

商品の画像です。`index.json` と同じフォルダに置いています。500×500ピクセルの WebP 形式で容量の上限は512KBです。

URL は `indexUrl` から決定しているため、`index.json` には記載していません。画像のハッシュ値が `details.thumbnail` と異なる場合、購入者の Avatance は画像を使用しません。画像を取得できない場合もバージョンの更新には影響しません。

## .avatance-key

販売者の署名鍵のバックアップです。パスフレーズで暗号化した秘密鍵が含まれているため、公開しないでください。

| 項目 | 内容 |
|---|---|
| `name` | 鍵の名前 |
| `publicKey` | 公開鍵。形式は `.avatance` と同一 |
| `kdf` | scrypt の値。`N` は131,072、`r` は8、`p` は1、`salt` は16バイト |
| `iv`、`tag` | AES-256-GCM の初期化ベクトル（12バイト）と認証タグ（16バイト）の Base64 |
| `data` | 暗号化した秘密鍵の Base64 |

暗号化の対象は秘密鍵の PKCS#8 DER です。パスフレーズは NFKC で正規化しています。公開鍵の文字列を認証の対象に含めているため、公開鍵を書き換えると復号に失敗します。

::: details JSON Schema
<<< @/public/schemas/key.schema.json
:::

## JSON Schema

スキーマはアプリの検査と同じ定義から生成しています。

::: details index.json
<<< @/public/schemas/envelope.schema.json
:::

::: details payload
<<< @/public/schemas/payload.schema.json
:::

次の検査は JSON Schema に含まれていません。

- `version` が Semantic Versioning の形式であること
- URL の正規化と、`files[].url` の形式
- `versions` の中の `version` の重複
- 制御文字の除去と、除去後の空欄の禁止
- 公開鍵の種類と、登録済みの値との一致

## 使用できないパッケージ ID

`com.vrchat.`、`com.unity.`、`local.avatance.` で始まるパッケージ ID は使用できません。
