<script setup lang="ts">
import type { SellerData, SellerKey } from "~~/shared/types"
import type { KeyNaming } from "./KeyNameModal.vue"

const props = defineProps<{ data: SellerData }>()
const { act } = useSeller()
const { ask } = useModals()
const naming = ref<KeyNaming | null>(null)
const passing = ref<{ key?: SellerKey } | null>(null)

async function removeKey(key: SellerKey) {
	if (await ask(`「${key.name}」を削除します。バックアップがない場合、この鍵の復元は不可能です。`, "削除"))
		await act(() => api("DELETE", `/seller/keys/${key.id}`), "削除しました。")
}
async function useForShop(key: SellerKey) {
	if (
		await ask(
			`「${key.name}」をショップ鍵に変更します。ショップ鍵を使用するバリエーションは書き出しと .avatance の差し替えが必要です。`,
			"変更",
			false,
		)
	)
		await act(() => api("POST", `/seller/keys/${key.id}/shop`), "変更しました。")
}
const menuOf = (key: SellerKey) => [
	[
		...(key.id === props.data.shopKeyId
			? []
			: [
					{
						label: "ショップ鍵として使用",
						icon: "i-lucide-store",
						onSelect: () => {
							useForShop(key)
						},
					},
				]),
		{
			label: "名前を変更",
			icon: "i-lucide-pencil",
			onSelect: () => {
				naming.value = { mode: "rename", key, name: key.name }
			},
		},
		{
			label: "鍵の更新",
			description: "漏洩または紛失の場合に新しい鍵に置き換えます。",
			icon: "i-lucide-rotate-cw",
			onSelect: () => {
				naming.value = { mode: "replace", key, name: `${key.name}（${new Date().getFullYear()}）` }
			},
		},
	],
	[
		{
			label: "削除",
			icon: "i-lucide-trash-2",
			color: "error" as const,
			disabled: !!key.uses || key.id === props.data.shopKeyId,
			onSelect: () => {
				removeKey(key)
			},
		},
	],
]
const menus = computed(() => new Map(props.data.keys.map((key) => [key.id, menuOf(key)])))
function addKey() {
	naming.value = { mode: "add", name: props.data.keys.length ? "" : "ショップ鍵" }
}
</script>

<template>
	<div id="seller-keys" class="pref">
		<h3>
			署名鍵<HelpTip
				text="更新情報が本人の作成したものであることを証明します。購入者は .avatance に含まれる公開鍵で検証します。"
			/>
		</h3>
		<div>
			<p class="note">
				紛失した場合、既存の購入者への更新の配信が不可能になります。発行後は必ずバックアップを作成してください。秘密鍵は暗号化して、この
				PC 内にのみ保存しています。
			</p>
			<table v-if="data.keys.length" v-columns="'seller-keys'" class="list">
				<thead>
					<tr>
						<th data-grow>名前</th>
						<th data-width="180">公開鍵の短縮表示</th>
						<th data-width="70">使用</th>
						<th data-width="110">バックアップ</th>
						<th />
					</tr>
				</thead>
				<tbody>
					<tr v-for="key in data.keys" :key="key.id">
						<td>
							{{ key.name }}
							<p v-if="key.id === data.shopKeyId" class="note">ショップ全体で使用</p>
						</td>
						<td class="note">{{ key.fingerprint }}</td>
						<td class="date">{{ key.uses }}件</td>
						<td class="date">{{ key.backedUpAt ? formatDate(key.backedUpAt) : "未作成" }}</td>
						<td>
							<div class="actions end">
								<UButton
									icon="i-lucide-download"
									:variant="key.backedUpAt ? 'outline' : 'solid'"
									@click="passing = { key }"
									>バックアップ</UButton
								><UDropdownMenu
									:items="menus.get(key.id)"
									:content="{ align: 'end' }"
									:ui="{ content: 'max-w-80' }"
									><UButton
										icon="i-lucide-ellipsis"
										variant="ghost"
										:aria-label="`${key.name} の操作`"
								/></UDropdownMenu>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
			<div class="actions">
				<UButton icon="i-lucide-key-round" :variant="data.keys.length ? 'outline' : 'solid'" @click="addKey"
					>鍵を発行</UButton
				><UButton icon="i-lucide-upload" @click="passing = {}">バックアップから読み込む</UButton>
			</div>
		</div>
		<KeyNameModal v-if="naming" :naming="naming" :data="data" @close="naming = null" />
		<SellerPassphrase v-if="passing" :target="passing.key" @close="passing = null" />
	</div>
</template>
