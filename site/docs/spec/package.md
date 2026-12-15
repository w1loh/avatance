---
title: パッケージの生成と提供
order: 4
---

# パッケージの生成と提供

購入した ZIP から VPM 形式のパッケージを生成し、VCC・ALCOM に提供するまでの処理を説明します。

## 処理の流れ

```mermaid
flowchart TD
	accTitle: ZIP から VCC・ALCOM への提供まで
	Z[購入した ZIP] --> V{{"VPM 形式か"}}
	V -->|はい| K[元の ZIP をそのまま使用]
	V -->|いいえ| U[unitypackage を展開]
	U --> C{{"Packages で<br>動作可能か"}}
	C -->|可能| B["package.json を付けて<br>ZIP に再構成"]
	C -->|不可能| X["Packages 導入不可として保管<br>理由を表示"]
	K --> R[VCC・ALCOM 用のリポジトリに掲載]
	B --> R
```

ZIP の直下に `package.json` があるものを VPM 形式として扱っています。VPM 形式の ZIP はほかの Unity 用のファイルと併用できません。

## unitypackage の変換

unitypackage は、GUID ごとのフォルダに素材、`.meta`、配置先を格納した tar.gz 形式のファイルです。

1. 各素材の配置先から `Assets/` を取り除き、パッケージの直下に配置します。
2. 元の `.meta` を使用し、GUID を維持します。同じ素材を参照するプレハブやマテリアルの関連付けは変わりません。
3. `package.json` を生成します。
4. 配置先の順に並べ、日時を2000年1月1日に固定して圧縮します。

```
変換前（unitypackage）               変換後（パッケージ）
Assets/Outfit/Outfit.prefab    →    package.json
Assets/Outfit/Outfit.fbx            Outfit/Outfit.prefab
                                    Outfit/Outfit.prefab.meta
                                    Outfit/Outfit.fbx
                                    Outfit/Outfit.fbx.meta
```

### 重複の扱い

| 状況 | 手動管理の商品 | 配布インデックスの商品 |
|---|---|---|
| GUID、配置先、内容が同一 | 1件にまとめる | 1件にまとめる |
| GUID と配置先が同一で、内容が異なる | Packages 導入不可 | 後のファイルを優先 |
| GUID が同一で、配置先が異なる | Packages 導入不可 | Packages 導入不可 |
| 配置先が同一で、GUID が異なる | Packages 導入不可 | Packages 導入不可 |

配布インデックスの商品では `files` の順に展開しています。

### Packages 導入不可の条件

`Packages` に配置すると正常に動作しない素材は Packages 導入の対象外としています。

| 条件 | 理由 |
|---|---|
| 定義ファイル（asmdef）に属さないプログラム | `Packages` では asmdef に属さないプログラムをコンパイルしない |
| プログラムとともに `StreamingAssets`、`Editor Default Resources`、`Gizmos` を含む | `Assets` の直下でのみ認識される |
| `Assets/` の場所を指定するプログラム、DLL、シェーダー | 配置の変更により参照が切れる |
| `Assets` 以外への配置 | パッケージの外に配置される |
| `.meta` の欠落 | GUID を維持できない |
| `package.json` という名前の素材 | 生成する `package.json` と重複する |

プログラムの判定の詳細は次のとおりです。

| 対象 | Packages 導入が可能な条件 |
|---|---|
| `.cs`、`.rsp` | 同じフォルダか上位のフォルダに `.asmdef` または `.asmref` がある |
| `.asmdef` | `name` が空でなく、素材内のほかの asmdef と重複しない |
| `.dll` | asmdef は不要。素材のフォルダを `Assets/` から指定する文字列を含まない |
| `.cs`（asmdef に属するもの） | 素材のフォルダを `Assets/` から指定する文字列を含まない |
| `.shader`、`.cginc`、`.hlsl` など | `"Assets/` で始まるパスを含まない |

テスト用の asmdef（名前が `Tests` で終わるものなど）に属するプログラムは、場所の指定を検査していません。

検査は文字列の照合で行っているため、正常に動作する素材を Packages 導入不可と判定する場合や、動作しない素材を検出できない場合があります。Packages 導入不可の素材は[Assets 導入](../guide/assets#導入の手順)で `Assets` に追加します。販売者が Packages 導入に対応させる方法は[配布インデックスの公開](../seller/#packages-導入に対応させる方法)に記載しています。

### 容量の上限

| 対象 | 件数 | 展開後の容量 |
|---|---|---|
| ZIP | 200,000件 | 32GiB |
| unitypackage | 600,000項目 | 32GiB |

ZIP の中の絶対パスと `..` を含むパスは、展開先の外への書き込みを防ぐため拒否しています。

## package.json

手動管理の商品では次の内容を生成しています。

```json
{
  "name": "local.avatance.0123456789abcdef",
  "displayName": "ショップA | セーラー服セット",
  "version": "1.0.0",
  "description": "元の表記: v1.0 / 対応: アバターA、アバターB",
  "unity": "2022.3",
  "author": { "name": "ショップA" },
  "vpmDependencies": {}
}
```

`name` は登録時に乱数から生成しています。同じ商品を別の PC で登録した場合は、異なる名前になります。配布インデックスの商品では `.avatance` の `packageId` を使用しているため、すべての PC で同一です。

## VCC・ALCOM 用のリポジトリ

Avatance は VPM 形式のリポジトリを PC 内で提供しています。

<AppShot name="alcom-view" alt="VCC・ALCOM に提供するパッケージの一覧" />

| URL | 内容 |
|---|---|
| `/vpm/index.json` | Packages 導入が有効なすべての商品。リポジトリの ID は `avatance.local` |
| `/vpm/shops/<ID>/index.json` | ショップ別に分割した場合の一覧。ID は `avatance.shop.<ID>` |
| `/vpm/<name>/<version>.zip` | パッケージ |

取得には `Authorization: Bearer <トークン>` が必要です。トークンは最初の使用時に生成する32バイトの乱数です。「VCC・ALCOM に追加」を押すと、次の URL でトークンを VCC・ALCOM に渡します。

```
vcc://vpm/addRepo?url=http%3A%2F%2F127.0.0.1%3A47610%2Fvpm%2Findex.json&headers[]=Authorization%3ABearer%20…
```

### 一覧の形式

```json
{
  "name": "Avatance",
  "id": "avatance.local",
  "url": "http://127.0.0.1:47610/vpm/index.json",
  "author": "Avatance",
  "packages": {
    "com.example.shop.outfit.standard": {
      "versions": {
        "1.1.0": {
          "name": "com.example.shop.outfit.standard",
          "displayName": "作者名 | 衣装 通常版",
          "version": "1.1.0",
          "url": "http://127.0.0.1:47610/vpm/com.example.shop.outfit.standard/1.1.0.zip"
        }
      }
    }
  }
}
```

| 項目 | 使用する場面 |
|---|---|
| `zipSHA256` | 手動管理の商品。配布インデックスの商品は生成前のため記載しない |
| `vrc-get.yanked` | 配布終了のバージョンと、移行済みの手動管理の商品 |
| `legacyPackages` | 手動管理の商品から移行した場合の、以前のパッケージ名 |

### ショップ別の分割

分割を有効にしたショップの商品は、VCC・ALCOM が分割後のリポジトリを2回取得した時点で全体の一覧から除外しています。リポジトリの追加が完了する前に商品が一覧から消えることを防ぐためです。

## 配布インデックスの商品の取得

VCC・ALCOM がパッケージを要求した時点で商品のファイルを取得しています。

```mermaid
sequenceDiagram
	accTitle: VCC・ALCOM の要求から導入まで
	participant L as VCC・ALCOM
	participant A as Avatance
	participant R as ブラウザと拡張
	participant B as BOOTH
	L->>A: ZIP を要求
	A->>R: ダウンロードの URL を開く
	R->>B: 購入者のログインで取得
	loop 50秒ごと
		A-->>L: 307 で待機を継続
	end
	R->>A: ダウンロードの完了を通知
	A->>A: SHA-256 を照合
	A->>A: パッケージを生成
	A-->>L: ZIP を返す
```

- 複数のファイルがある場合は、1件ずつ順に取得します。保管済みのファイルは取得しません。
- 1件の待機は30分までです。
- VCC・ALCOM の通信が切断されないように、50秒ごとに転送で応答しています。転送は9回までで、以後は `503` を返します。`503` の後も取得は継続するため、完了後に再度実行すると導入できます。
- SHA-256 が一致しない場合は中止し、理由を Avatance に表示します。
