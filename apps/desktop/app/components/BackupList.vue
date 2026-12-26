<script setup lang="ts">
import type { Backup, BackupKind, RestoreResult } from "~~/shared/types"

const KINDS: Record<BackupKind, string> = { daily: "自動", update: "更新の直前", restore: "復元の直前" }

const { attempt, tryRead, toast } = useNotice()
const { ask } = useModals()
const backups = shallowRef<Backup[] | null>(null)
const busy = ref("")

async function load() {
	const found = await tryRead(() => api<Backup[]>("GET", "/backups"))
	if (found.ok) backups.value = found.value
}
onMounted(load)

async function restore(backup: Backup) {
	const at = formatDateTime(backup.createdAt)
	const agreed = await ask(
		`ライブラリを ${at} の状態に戻します。以後の商品の登録、分類、メモなどの変更は失われます。以後に追加したファイルは未整理に戻ります。今の状態は「復元の直前」として保存します。`,
		"復元",
	)
	if (!agreed) return
	busy.value = backup.name
	const done = await attempt(() => api<RestoreResult>("POST", "/backups/restore", { name: backup.name }))
	busy.value = ""
	if (!done.ok) return
	const { missing } = done.value
	toast(
		`${at} の状態に戻しました。${missing ? `${missing}件のファイルは削除済みです。必要な場合は再度ダウンロードしてください。` : ""}`,
	)
	await load()
}
</script>

<template>
	<div class="pref">
		<h3>
			ライブラリの復元<HelpTip
				text="商品、分類、メモなどの登録情報を、以前の状態に戻します。追加したファイル、設定、販売者の情報、プロジェクトのファイルは変更しません。"
			/>
		</h3>
		<div>
			<ul v-if="backups?.length" class="pref-items">
				<li v-for="b in backups" :key="b.name">
					<span
						>{{ formatDateTime(b.createdAt)
						}}<small
							>{{ KINDS[b.kind] }}{{ b.products === null ? "" : `・商品 ${b.products}件` }}</small
						></span
					>
					<UButton
						icon="i-lucide-history"
						:aria-label="`${formatDateTime(b.createdAt)} の状態に復元`"
						:loading="busy === b.name"
						:disabled="!!busy"
						@click="restore(b)"
						>復元</UButton
					>
				</li>
			</ul>
			<p v-else-if="backups" class="note">控えはありません。Avatance の起動中に1日1回、自動で保存します。</p>
		</div>
	</div>
</template>
