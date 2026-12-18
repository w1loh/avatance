<script setup lang="ts">
import type { ExportResult, PublicCheck } from "~~/shared/types"

const props = defineProps<{ result: ExportResult }>()
const emit = defineEmits<{ close: [] }>()
const { attempt, tryRead } = useNotice()
const { archive, saveCard } = useSeller()
const checks = ref<Record<string, PublicCheck>>({})
const busy = ref(false)
const group = (change: string) => props.result.variants.filter((v) => v.change === change)
const first = group("first")
const replaced = group("replace")
const hosted = ref(props.result.hosted)
const deploying = ref(false)

async function deploy() {
	deploying.value = true
	const done = await attempt(() => api("POST", "/seller/hosting/deploy"))
	deploying.value = false
	if (done.ok) hosted.value = { ok: true, message: null }
}

async function verify() {
	busy.value = true
	for (const { id } of props.result.variants) {
		const found = await tryRead(() => api<PublicCheck>("POST", `/seller/variants/${id}/verify`))
		if (found.ok) checks.value = { ...checks.value, [id]: found.value }
	}
	busy.value = false
}
</script>

<template>
	<BaseModal title="書き出しの完了" width="max-w-150" @close="emit('close')">
		<p>
			{{ result.variants.length }}件に署名し、出力先フォルダに保存しました。{{
				hosted?.ok ? "" : "公開には次の作業が必要です。"
			}}
		</p>
		<ol class="tasks">
			<li v-if="hosted?.ok">
				<strong>Cloudflare に公開しました</strong>
				<p class="note">反映まで数分かかる場合があります。「公開を確認」で内容を検査できます。</p>
			</li>
			<li v-else-if="hosted">
				<div class="row">
					<strong>Cloudflare への公開に失敗しました</strong><span class="spacer" /><UButton
						icon="i-lucide-cloud-upload"
						:loading="deploying"
						:disabled="deploying"
						@click="deploy"
						>再公開</UButton
					>
				</div>
				<p class="problem">{{ hosted.message }}</p>
			</li>
			<li v-else>
				<div class="row">
					<strong>出力先フォルダの公開</strong><span class="spacer" /><UButton
						icon="i-lucide-folder-open"
						@click="attempt(() => api('POST', '/seller/output'))"
						>フォルダを開く</UButton
					>
				</div>
				<p class="note">
					使用している公開先にフォルダの内容を置いてください。GitHub Pages
					の場合は、変更をコミットしてプッシュしてください。{{
						result.pageKept ? "既存の index.html は変更していません。" : ""
					}}
				</p>
			</li>
			<li v-if="result.moved">
				<div class="row">
					<strong>以前の公開先の更新</strong><span class="spacer" /><UButton
						icon="i-lucide-download"
						@click="archive(true)"
						>ZIP で保存</UButton
					>
				</div>
				<p class="note">
					既存の購入者に新しい URL を通知するファイルです。以前の公開先に配置し、公開を継続してください。
				</p>
			</li>
			<li v-if="first.length">
				<strong>.avatance.zip を BOOTH に追加</strong>
				<p class="note">
					ダウンロードフォルダに保存し、展開せずに同じバリエーションの作品ファイルとして追加してください。初回のみの作業です。
				</p>
				<div v-for="v in first" :key="v.id" class="row">
					<span>{{ v.name }}</span><span class="spacer" /><UButton
						icon="i-lucide-download"
						@click="saveCard(v.id)"
						>保存</UButton
					>
				</div>
			</li>
			<li v-if="replaced.length">
				<strong>BOOTH の .avatance.zip の差し替え</strong>
				<p class="note">
					署名鍵または公開 URL を変更したため、以前のファイルを削除し、新しいファイルを追加してください。
				</p>
				<div v-for="v in replaced" :key="v.id" class="row">
					<span>{{ v.name }}</span><span class="spacer" /><UButton
						icon="i-lucide-download"
						@click="saveCard(v.id)"
						>保存</UButton
					>
				</div>
			</li>
		</ol>
		<p v-if="!first.length && !replaced.length" class="note">BOOTH の .avatance.zip の差し替えは不要です。</p>
		<ul v-if="Object.keys(checks).length" class="checked">
			<li v-for="v in result.variants" :key="v.id">
				<strong>{{ v.name }}</strong>
				<p v-if="checks[v.id]" :class="checks[v.id]!.result === 'same' ? 'note' : 'problem'">
					{{ checks[v.id]!.message }}
				</p>
			</li>
		</ul>
		<template #footer
			><UTooltip text="公開先の内容が書き出した内容と一致するかを検査します。"
				><UButton icon="i-lucide-globe" :loading="busy" :disabled="busy" @click="verify"
					>公開を確認</UButton
				></UTooltip
			><UButton class="ml-auto" variant="solid" @click="emit('close')">閉じる</UButton></template
		>
	</BaseModal>
</template>
