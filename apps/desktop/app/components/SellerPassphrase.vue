<script setup lang="ts">
import type { SellerKey } from "~~/shared/types"

const props = defineProps<{ target?: SellerKey }>()
const emit = defineEmits<{ close: [] }>()
const { act, download } = useSeller()
const file = ref<File | null>(null)
const passphrase = ref("")
const again = ref("")
const busy = ref(false)
const short = computed(() => passphrase.value.length < 12)
const problem = computed(() =>
	!passphrase.value
		? ""
		: short.value
			? `パスフレーズは12文字以上で入力してください。現在は${passphrase.value.length}文字です。`
			: again.value && again.value !== passphrase.value
				? "パスフレーズが一致しません。"
				: "",
)

async function submit() {
	busy.value = true
	const { target } = props
	if (target) {
		const backup = await act(() =>
			api<{ name: string; text: string }>("POST", `/seller/keys/${target.id}/backup`, {
				passphrase: passphrase.value,
			}),
		)
		if (backup.ok) {
			download(backup.value.name, backup.value.text)
			emit("close")
		}
	} else if (
		(
			await act(
				async () =>
					api("POST", "/seller/keys/import", {
						text: await file.value!.text(),
						passphrase: passphrase.value,
					}),
				"鍵を読み込みました。",
			)
		).ok
	)
		emit("close")
	busy.value = false
}
</script>

<template>
	<BaseModal :title="target ? '鍵のバックアップ' : 'バックアップの読み込み'" @close="emit('close')">
		<form id="passphrase" class="form" autocomplete="off" @submit.prevent="submit">
			<p v-if="target">
				「{{
					target.name
				}}」をパスフレーズで暗号化して保存します。復元にはファイルとパスフレーズの両方が必要です。パスフレーズの再発行は不可能です。
			</p>
			<div v-else class="row">
				<FileButton accept=".avatance-key" @choose="file = $event[0] ?? null" /><span class="file-name">{{
					file?.name ?? ".avatance-key ファイルを選択してください。"
				}}</span>
			</div>
			<FieldRow :label="target ? 'パスフレーズ（12文字以上）' : 'パスフレーズ'"
				><UInput
					v-model="passphrase"
					type="password"
					required
					maxlength="500"
					autocomplete="new-password"
					autofocus
			/></FieldRow>
			<FieldRow v-if="target" label="パスフレーズ（再入力）"
				><UInput v-model="again" type="password" required maxlength="500" autocomplete="new-password"
			/></FieldRow>
			<p v-if="target" class="note" :class="{ problem }">
				{{ problem || "ファイルは公開用のフォルダとは別の安全な場所に保管してください。" }}
			</p>
		</form>
		<template #footer
			><UButton class="ml-auto" @click="emit('close')">キャンセル</UButton
			><UButton
				:icon="target ? 'i-lucide-download' : 'i-lucide-upload'"
				variant="solid"
				type="submit"
				form="passphrase"
				:loading="busy"
				:disabled="busy || (target ? short || again !== passphrase : !file || !passphrase)"
				>{{ target ? "保存" : "読み込む" }}</UButton
			></template
		>
	</BaseModal>
</template>
