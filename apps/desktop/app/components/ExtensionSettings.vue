<script setup lang="ts">
const { state } = useSync()
const { attempt, tryRead } = useNotice()
const extensionDir = ref("")
const pairing = ref<{ code: string; expiresAt: number } | null>(null)

onMounted(async () => {
	const found = await tryRead(() => api<{ path: string }>("GET", "/extension-folder"))
	if (found.ok) extensionDir.value = found.value.path
})
watch(
	() => state.value!.extension?.pairedAt,
	() => {
		pairing.value = null
	},
)

async function pair() {
	pairing.value = (await attempt(() => api("POST", "/pair"))).value ?? null
}
</script>

<template>
	<div class="pref">
		<h3>
			ブラウザの拡張<HelpTip
				text="BOOTH でダウンロードしたファイルを商品名や画像とともに自動で「未整理」に追加します。未接続の場合もファイルのドロップで登録可能です。"
			/>
		</h3>
		<div>
			<p>
				{{ state!.extension ? `接続済み（${formatDate(state!.extension.pairedAt)}）` : "未接続" }}
			</p>
			<div v-if="pairing" class="pair">
				<strong>{{ pairing.code }}</strong
				><CopyButton :text="pairing.code" label="接続用のコードをコピー" /><span
					>5分以内に Avatance Connector のアイコンから入力してください。</span
				>
			</div>
			<FoldSection v-if="!state!.extension" title="拡張の導入手順">
				<ol>
					<li>
						Chrome のアドレス欄に次の URL を入力し、右上の「デベロッパー モード」を有効にしてください。
						<div class="copy">
							<code>chrome://extensions</code
							><CopyButton text="chrome://extensions" label="拡張機能の URL をコピー" />
						</div>
					</li>
					<li>
						「パッケージ化されていない拡張機能を読み込む」を押し、フォルダの選択画面に次のパスを貼り付けて指定してください。
						<div class="copy">
							<code>{{ extensionDir }}</code
							><CopyButton :text="extensionDir" label="拡張のフォルダのパスをコピー" /><UButton
								icon="i-lucide-folder-open"
								@click="attempt(() => api('POST', '/extension-folder'))"
								>開く</UButton
							>
						</div>
					</li>
					<li>下のボタンでコードを表示し、拡張のアイコンから入力してください。</li>
				</ol>
			</FoldSection>
			<UButton icon="i-lucide-key-round" @click="pair">{{
				state!.extension ? "再接続" : "接続用のコードを表示"
			}}</UButton>
		</div>
	</div>
</template>
