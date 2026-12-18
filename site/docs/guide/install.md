---
title: インストール
group: はじめに
order: 3
---

<script setup>
import { useData } from 'vitepress'
const { theme } = useData()
</script>

# インストール

## 必要な環境

- Windows 10 または 11（64ビット）
- VCC または [ALCOM](https://vrc-get.anatawa12.com/ja/alcom/)
- Chrome 系のブラウザ（拡張を使用する場合）

## インストーラーの実行

1. <template v-if="theme.release"><a :href="theme.release.url" download>{{ theme.release.name }}</a>（バージョン {{ theme.release.version }}、{{ theme.release.published }} 公開）をダウンロードしてください。</template><template v-else-if="theme.repository"><a :href="`${theme.repository}/releases/latest`">最新バージョンのページ</a>から `Avatance_<バージョン>_x64-setup.exe` をダウンロードしてください。</template><template v-else>配布ページから `Avatance_<バージョン>_x64-setup.exe` をダウンロードしてください。</template>
2. ダウンロードしたファイルを実行し、画面の指示に従ってください。管理者の権限が必要です。

アプリは `C:\Program Files\Avatance` に、素材と設定は[保存先](../reference/privacy#保存先)のフォルダに保存しています。

::: warning 「Windows によって PC が保護されました」と表示された場合
インストーラーに署名がないため、Windows が警告を表示する場合があります。ダウンロード元が上記のリンクであることを確認し、「詳細情報」から「実行」を選択してください。
:::

## 起動と常駐

ウィンドウを閉じても Avatance は通知領域に常駐しています。VCC・ALCOM は導入のたびに Avatance から素材を取得するため、使用中は Avatance を起動しておく必要があります。

通知領域のアイコンを右クリックすると、次の項目を表示します。

| 項目 | 動作 |
|---|---|
| Avatance を開く | ウィンドウを表示 |
| Windows の起動時に開始 | サインイン時の自動起動を切替 |
| 終了 | 常駐を終了 |

## 初期設定の確認

<Step image="general" alt="設定の一般の画面">

「設定」の「一般」でファイルの扱いと保存先を確認してください。

拡張で受信したファイルはアプリに複製を保存した後、ダウンロードフォルダから削除します。ダウンロードフォルダにも残す場合は、先頭の項目を無効にしてください。

素材の容量が大きい場合は「保存先を変更」で別のドライブを指定してください。変更時に素材を複製し、元のフォルダのファイルは残します。

</Step>

## 新しいバージョンへの更新

新しいバージョンがあると、起動時に通知を表示します。通知または「設定」の「About」で「更新する」を押すと、新しいバージョンをダウンロードして Avatance を再起動します。登録済みの素材と設定はそのまま残ります。

ダウンロードしたファイルは、作者の署名で改ざんがないことを確認してから実行しています。更新中に Windows の確認画面が表示された場合は「はい」を押してください。

新しいインストーラーを直接実行しても、同じように更新できます。

::: warning 更新前の複製
新しいバージョンで一度開いたデータは、以前のバージョンで開けない場合があります。以前のバージョンに戻す可能性がある場合は、更新前に[保存先](../reference/privacy#保存先)のフォルダを複製してください。
:::

## アンインストール

Windows の「設定」の「アプリ」から Avatance をアンインストールしてください。素材と設定は削除せず、[保存先](../reference/privacy#保存先)のフォルダに残します。再びインストールすると、そのまま使用できます。不要な場合はフォルダを削除してください。
