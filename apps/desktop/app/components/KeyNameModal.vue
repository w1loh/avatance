<script setup lang="ts">
import type { SellerData, SellerKey } from "~~/shared/types"

export interface KeyNaming {
	mode: "add" | "rename" | "replace"
	key?: SellerKey
	name: string
}

const props = defineProps<{ naming: KeyNaming; data: SellerData }>()
const emit = defineEmits<{ close: [] }>()
const { act } = useSeller()
const TITLES = { add: "鍵を発行", rename: "鍵の名前を変更", replace: "鍵の更新" }
const name = ref(props.naming.name)
const affected = computed(() => {
	const id = props.naming.key?.id
	return props.data.items.flatMap((item) =>
		item.variants.filter((v) => v.usedKeyId === id).map((v) => `${item.name} / ${v.name}`),
	)
})

async function save() {
	const { mode, key } = props.naming
	const body = { name: name.value }
	const done = await act(
		() =>
			mode === "rename"
				? api("PATCH", `/seller/keys/${key!.id}`, body)
				: api("POST", mode === "add" ? "/seller/keys" : `/seller/keys/${key!.id}/replace`, body),
		mode === "rename" ? "変更しました。" : "鍵を発行しました。続けてバックアップを作成してください。",
	)
	if (done.ok) emit("close")
}
</script>

<template>
	<BaseModal :title="TITLES[naming.mode]" @close="emit('close')">
		<form id="key-name" class="form" @submit.prevent="save">
			<template v-if="naming.mode === 'replace'">
				<p>
					「{{ naming.key!.name }}」を使用する、次の{{
						naming.key!.uses
					}}件のバリエーションの鍵を変更します。変更後は書き出しと BOOTH の .avatance
					の差し替えが必要です。既存の購入者は新しい .avatance の登録まで更新を受信できません。
				</p>
				<ul class="affected">
					<li v-for="item in affected" :key="item">{{ item }}</li>
				</ul>
			</template>
			<p v-else-if="naming.mode === 'add' && data.keys.length" class="note">
				共同制作など、ショップ鍵と分ける必要がある場合にのみ発行してください。発行後に商品またはバリエーションの設定で割り当ててください。
			</p>
			<FieldRow label="鍵の名前" tip="管理用の名前です。購入者には表示されません。"
				><UInput v-model="name" required maxlength="200" autofocus
			/></FieldRow>
		</form>
		<template #footer
			><UButton class="ml-auto" @click="emit('close')">キャンセル</UButton
			><UButton variant="solid" type="submit" form="key-name">{{
				naming.mode === "rename" ? "変更" : "発行"
			}}</UButton></template
		>
	</BaseModal>
</template>
