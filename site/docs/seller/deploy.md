---
title: 公開先の選択と公開の手順
order: 3
---

# 公開先の選択と公開の手順

書き出したファイルは静的なファイルを公開できるサービスに置いてください。専用のサーバーやデータベースは不要です。

公開先はどのサービスでも使用できます。GitHub Pages、ロリポップ！デプロイナウ、Netlify、レンタルサーバーなど、[公開先の条件](#公開先の条件)を満たす場所を選んでください。Cloudflare だけは Avatance から[自動で公開](#cloudflare-への自動公開)できます。ほかのサービスでは出力先フォルダの内容を自分で公開してください。

各サービスの手順と制限は2026年12月19日時点の公式の文書に基づいています。変更されている場合は公式の文書を優先してください。

## 公開するファイル

「すべて書き出す」を押すと、出力先フォルダに次の構成で保存します。

```
shop-index/                  出力先フォルダ
├─ index.html                商品の一覧（任意）
├─ starry-dress/             商品
│  ├─ standard/              バリエーション
│  │  ├─ index.json
│  │  └─ thumbnail.webp
│  └─ full/
│     ├─ index.json
│     └─ thumbnail.webp
└─ moon-boots/
   └─ standard/
      ├─ index.json
      └─ thumbnail.webp
```

公開 URL が `https://example.github.io/shop/` の場合、`shop-index` の中の `starry-dress/standard/index.json` は、`https://example.github.io/shop/starry-dress/standard/index.json` で公開されます。**公開するのは出力先フォルダの中身です。** 出力先フォルダ自体を1階層として含めると、URL が一致しません。

秘密鍵と商品の ZIP は出力先フォルダに含まれていません。鍵のバックアップ（`.avatance-key`）は出力先フォルダに保存しないでください。

公開 URL をブラウザで開くと、`index.html` の商品一覧が表示されます。

<AppShot name="public-page" alt="自動で作成される商品一覧のページ" />

## 公開先の条件

| 条件 | 内容 |
|---|---|
| 通信 | `https://` で取得可能 |
| 認証 | ログインやパスワードが不要 |
| URL | 変更の予定がない。独自ドメインも使用可能 |
| 構成 | フォルダの階層を維持して公開可能 |
| 転送 | 5回以内。すべて `https://` |

`Content-Type` の設定は不要です。CORS の設定もアプリから直接取得するため不要です。

## サービスの比較

| サービス | 公開の方法 | 無料の範囲 | 注意点 |
|---|---|---|---|
| [GitHub Pages](#github-pages) | Git | 公開リポジトリ。サイト1GB、転送量100GB/月 | 商取引を主目的とするサイトは対象外 |
| [Cloudflare（自動公開）](#cloudflare-への自動公開) | Avatance から自動 | 1バージョン20,000ファイル、1件25MiB。静的ファイルへのリクエストは無料 | サブドメインが URL に表示される |
| [Cloudflare Pages](#cloudflare-pages) | ドロップ、Git、コマンド | ドロップは1,000件まで。1件25MiB | 未公開の URL でもトップページを表示する場合がある |
| [Netlify](#netlify) | ドロップ、Git、コマンド | 300クレジット/月 | 1回の公開で15クレジットを消費 |
| [ロリポップ！デプロイナウ](#ロリポップ！デプロイナウ) | ドロップ、Git、コマンド | 転送量100GB/月、アップロード100MB | HTML ファイルが1件以上必要 |
| [レンタルサーバーなど](#レンタルサーバーなど) | FTP など | 契約内容による | HTTPS の設定が必要 |

選択の目安は次のとおりです。

```mermaid
flowchart TD
	accTitle: 公開先の選択の目安
	Q1{{"レンタルサーバーを<br>契約済み"}} -->|はい| R[契約済みのサーバー]
	Q1 -->|いいえ| Q0{{"公開の作業を<br>自動にしたい"}}
	Q0 -->|はい| C["Cloudflare の自動公開"]
	Q0 -->|いいえ| Q2{{"Git の使用経験"}}
	Q2 -->|ある| G["GitHub Pages など<br>Git で公開"]
	Q2 -->|ない| Q3{{"月20回を超えて<br>公開する予定"}}
	Q3 -->|ない| D["Cloudflare Pages、Netlify、<br>デプロイナウのドロップ"]
	Q3 -->|ある| E["Cloudflare Pages、<br>デプロイナウ"]
```

公開 URL を後で変更すると、BOOTH の `.avatance` の差し替えが必要です。独自ドメインを使用すると、サービスを変更しても公開 URL を維持できます。

## 公開までの共通の手順

1. 公開先のサービスでサイトを作成して URL を確認してください。
2. Avatance の「販売者」の「ショップ設定」の「更新インデックスの公開先」で「ほかのサービスに自分で公開」を選び、「公開 URL」にその URL を入力してください。
3. 「商品管理」で「すべて書き出す」を押してください。
4. 出力先フォルダの内容を公開してください。
5. [「公開を確認」](#公開の確認)で内容の一致を確認してください。

<AppShot name="seller-publishing" alt="「更新インデックスの公開先」の入力欄。公開 URL と出力先フォルダを指定" />

URL は最初の公開の後に決まる場合があります。その場合は説明文だけを記載した `index.html` を公開して URL を確認し、公開 URL を入力してから書き出します。

## Cloudflare への自動公開

Cloudflare と連携すると「すべて書き出す」と同時に、Avatance が Cloudflare の Workers に出力先フォルダと同じ内容を公開します。フォルダのドロップやコマンドは不要です。

### 初回の設定

1. [Cloudflare](https://dash.cloudflare.com/sign-up) のアカウントを作成してください。
2. Avatance の「販売者」の「ショップ設定」で、ショップ情報を保存してください。
3. 「更新インデックスの公開先」で「Cloudflare で自動公開」を選び、「Cloudflare と連携」を押してブラウザで Avatance を許可してください。
4. Avatance に戻り、アカウントと Worker の名前を確認して「公開先を設定」を押してください。

公開 URL は `https://Worker の名前.サブドメイン.workers.dev/` に自動で設定されます。サブドメインが未登録のアカウントでは、名前の入力欄を表示します。

### 2回目以降

「すべて書き出す」を押すだけです。前回から変わったファイルだけを送信します。書き出しをせずに公開し直す場合は「更新インデックスの公開先」の「今すぐ公開」を押してください。

### サブドメインと URL の変更

サブドメインは Cloudflare のアカウント全体の名前で、公開 URL に表示されます。後から Cloudflare のダッシュボードで変更できますが、変更すると公開 URL も変わります。その場合は次の作業が必要になるため、最初に公開しても構わない名前を選んでください。

- BOOTH の `.avatance` の差し替え
- 以前の URL での移転情報の公開の継続

独自ドメインを Worker に割り当てると、サブドメインや公開先のサービスを変えても公開 URL を維持できます。

### 権限と解除

Avatance が使用するのは、Cloudflare のアカウント設定の読み取り（Account Settings Read）と Workers の管理（Workers Admin）の権限です。Workers Editor の権限では新しい Worker の作成が拒否されるため、Workers Admin を使用しています。操作するのは「公開先を設定」で指定した名前の Worker だけです。連携の情報はこの PC だけで復号できる形で保存しています。

「更新インデックスの公開先」の「連携を解除」で、Avatance に与えた権限を取り消します。公開済みのファイルは Cloudflare に残ります。

### 制限

- 1バージョンのファイルは20,000件まで、1件の上限は25MiBです。
- 静的ファイルへのリクエストは無料で、回数の上限はありません。

公式の文書: [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)、[workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)、[制限](https://developers.cloudflare.com/workers/platform/limits/)

## GitHub Pages

変更の履歴が残るため、Git を使用している場合に適しています。無料プランでは公開リポジトリが対象です。リポジトリには更新情報だけを置き、商品のファイルは追加しないでください。

### 初回の設定

1. GitHub で、公開リポジトリを作成してください。ここではリポジトリ名を `shop` とします。
2. リポジトリを PC に複製し、そのフォルダを Avatance の「出力先フォルダ」に指定してください。
3. 「公開 URL」に `https://ユーザー名.github.io/shop/` を入力してください。リポジトリ名が `ユーザー名.github.io` の場合は、`https://ユーザー名.github.io/` です。
4. 「すべて書き出す」を押してください。
5. 出力先フォルダの直下に空のファイル `.nojekyll` を追加してください。GitHub による変換処理を省略するためのファイルです。
6. 変更をコミットしてプッシュしてください。
7. リポジトリの「Settings」の「Pages」を開き、「Build and deployment」の「Source」で「Deploy from a branch」を選択してください。
8. 「Branch」で `main` と `/ (root)` を選択し、「Save」を押してください。

```sh
git clone https://github.com/ユーザー名/shop.git
cd shop
git add .
git commit -m "更新情報を追加"
git push
```

### 2回目以降

書き出しの後に変更をコミットしてプッシュします。反映には最大で10分かかります。

### 制限

- サイトの容量は1GB、転送量は月100GBが目安です。
- 公開リポジトリの内容と変更の履歴は誰でも閲覧できます。
- GitHub Pages はオンラインビジネスや電子商取引サイトの運営を主目的とする無料のホスティングとしての使用を認めていません。更新情報の公開が該当するかについて、公式の見解は確認できていません。販売に使用する場合は[制限の説明](https://docs.github.com/ja/pages/getting-started-with-github-pages/github-pages-limits)と利用規約を確認してください。

公式の文書: [公開元の設定](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)、[独自ドメインの設定](https://docs.github.com/ja/pages/configuring-a-custom-domain-for-your-github-pages-site)

## Cloudflare Pages

ブラウザへのドロップだけで公開できます。Git の知識は不要です。

### 初回の設定

1. Cloudflare のダッシュボードで「Workers & Pages」を開き、「Create application」を押してください。
2. Pages の「Get started」から「Drag and drop your files」を選択してください。
3. プロジェクト名を入力してください。`shop` の場合の URL は `https://shop.pages.dev/` です。同じ名前が使用済みの場合は末尾に文字が付きます。
4. 表示された URL を Avatance の「公開 URL」に入力し、書き出してください。
5. 出力先フォルダをドロップし、「Deploy site」を押してください。

### 2回目以降

プロジェクトを開いて「Create a new deployment」を選択し、出力先フォルダを再度ドロップしてください。

### 404.html の追加

Cloudflare Pages では `404.html` がない場合、存在しない URL にトップページの `index.html` を返します。公開の漏れがあると、「公開を確認」の結果は「未公開」ではなく「書き出した内容と異なります」になります。

原因を判別できるように、次の内容の `404.html` を出力先フォルダの直下に追加することを推奨します。Avatance はこのファイルを変更しません。

```html
<!doctype html>
<meta charset="utf-8">
<title>ページが見つかりません</title>
<p>ページが見つかりません。</p>
```

### コマンドでの公開

```sh
npx wrangler login
npx wrangler pages deploy D:\shop-index --project-name shop
```

### 制限

- ドロップでの公開は1,000件、コマンドでの公開は20,000件までです。1件の上限は25MiBです。
- ドロップで作成したプロジェクトは Git 連携に変更できません。Git を使用する場合は新しいプロジェクトを作成してください。

Cloudflare は新規の静的サイトに Workers Static Assets を推奨しています。Avatance の[自動公開](#cloudflare-への自動公開)もこの方式を使用しています。手動で使用する場合は出力先フォルダとは別の場所に次の `wrangler.jsonc` を作成し、`npx wrangler deploy` を実行してください。

```json
{
  "name": "shop",
  "compatibility_date": "2026-12-15",
  "assets": { "directory": "D:/shop-index" }
}
```

公式の文書: [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)、[ページの配信](https://developers.cloudflare.com/pages/configuration/serving-pages/)、[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)

## Netlify

ブラウザへのドロップだけで公開できます。無料プランでは公開の回数に注意が必要です。

### 初回の設定

1. Netlify にログインし、[Netlify Drop](https://app.netlify.com/drop) に出力先フォルダをドロップしてください。
2. 表示された URL を確認してください。プロジェクト名を変更すると、URL も `https://プロジェクト名.netlify.app/` に変わります。
3. URL を Avatance の「公開 URL」に入力し、再度書き出してください。
4. 下記の手順で書き出した内容に更新してください。

### 2回目以降

プロジェクトの「Deploys」を開き、ページの下部の欄に出力先フォルダをドロップしてください。Git と連携済みのプロジェクトではこの欄を使用できません。

### コマンドでの公開

```sh
npm install -g netlify-cli
netlify login
netlify deploy --prod --dir=D:\shop-index
```

### 制限

無料プランは月300クレジットが上限です。本番への公開は1回15クレジット、転送量は1GBあたり20クレジット、リクエストは1万回あたり2クレジットを消費します。公開のみの消費でも月20回が上限です。

上限に達すると、次の月まですべてのプロジェクトが停止します。停止中は購入者の Avatance も更新情報を取得できません。取得済みのバージョンは引き続き使用できます。

公式の文書: [公開の作成](https://docs.netlify.com/deploy/create-deploys/)、[料金](https://www.netlify.com/pricing/)

## ロリポップ！デプロイナウ

日本語の画面で操作できます。無料プランを含む全プランで商用利用と独自ドメインの使用が可能です。

### 初回の設定

1. [ロリポップ！デプロイナウ](https://lolipop.jp/deploy-now/)に登録し、「プロジェクトを作成」を開いてください。
2. 出力先フォルダをドロップし、フレームワークで「静的サイト」を選択して公開してください。
3. 表示された URL を Avatance の「公開 URL」に入力し、再度書き出してください。
4. 下記のコマンドまたは GitHub 連携で書き出した内容に更新してください。

HTML ファイルが1件もない場合、公開に失敗します。「ショップ設定」の「更新インデックスの公開先」で「商品の一覧を表示する index.html を作成」を有効にしてください。

### 2回目以降

更新にはコマンドまたは GitHub 連携を使用します。コマンドには Node.js 22.12 以降が必要です。ブラウザでの既存のプロジェクトの更新方法は公式の文書に記載がありません。

```sh
npm i -g lolipop
lolipop login
cd D:\shop-index
lolipop project link
lolipop deploy
```

GitHub 連携ではリポジトリへのプッシュのたびに自動で公開します。

### 制限

- 無料プランはプロジェクト200件、転送量100GB/月、100万リクエスト/月、アップロード100MBまでです。
- `.` で始まるファイルは公開されません。書き出したファイルには含まれていないため影響はありません。

公式の文書: [静的サイト](https://deploy.lolipop.jp/docs/frameworks/static)、[プラン](https://deploy.lolipop.jp/docs/plans)、[コマンド](https://deploy.lolipop.jp/docs/cli)

## レンタルサーバーなど

契約済みのレンタルサーバーや独自のサーバーも使用できます。

1. 公開用のフォルダを作成し、URL を確認してください。例: `https://example.com/avatance/`
2. URL を Avatance の「公開 URL」に入力し、書き出してください。
3. 出力先フォルダの中身を階層を維持して FTP などでアップロードしてください。

出力先フォルダを指定しない場合は、「ZIP で保存」で公開用のファイルをまとめて取得できます。展開した内容をそのままアップロードしてください。

サーバー側でアクセス制限、海外からの接続の制限、不審なアクセスの検査を設定している場合は、公開用のフォルダを対象から外してください。購入者の Avatance が取得できない原因になります。

### ほかのサービス

| サービス | 確認が必要な内容 |
|---|---|
| Vercel | 無料の Hobby プランは個人的かつ非商用の使用に限定 |
| GitLab Pages | `.gitlab-ci.yml` の設定と、`public` フォルダへの配置が必要 |
| Google ドライブ、Dropbox など | 共有用の URL ではフォルダの階層を維持できないため、使用不可 |

## 公開の確認

公開後に「公開を確認」を押してください。書き出しの完了画面と、バリエーションの詳細の両方で実行できます。

<AppShot name="seller-published" alt="「公開を確認」の結果。2件とも「書き出した内容を公開中です。」と表示" />

Avatance は購入者と同じ方法で公開 URL から取得し、書き出した内容と比較しています。

<AppShot name="seller-unpublished" alt="「公開を確認」の結果。2件とも未公開と表示" />

| 表示 | 原因と対処 |
|---|---|
| 書き出した内容を公開中です | 対処は不要です。 |
| 未公開です | URL にファイルがありません。出力先フォルダ自体が1階層として含まれていないか、公開 URL に誤りがないかを確認してください。 |
| 以前の内容を公開中です | アップロードの漏れ、または反映の待機中です。数分後に再度確認してください。 |
| 別のバリエーションの内容です | フォルダの入れ替わりがあります。出力先フォルダの内容を、階層を維持して再度公開してください。 |
| 書き出した内容と異なります | Avatance 以外のページが表示されている可能性があります。ブラウザで URL を開き、内容を確認してください。 |
| 画像が異なります、画像を取得できません | `thumbnail.webp` が未公開、または反映の待機中です。更新情報は公開済みです。 |

初回は「公開を確認」の後に [.avatance を BOOTH に登録](./#.avatance-の-booth-への登録)してください。
