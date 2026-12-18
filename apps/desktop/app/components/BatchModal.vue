<script setup lang="ts">
import { isPlainVersion, normalizeVersion } from "@avatance/shared"
import { type BoothSuggestion, FIRST_VERSION, MAIN_PACKAGE } from "~~/shared/types"

const props = defineProps<{ hashes: string[] }>()
const { state, manual, avatarNames, refresh } = useSync()
const { batchHashes } = useRequests()
const { toast } = useNotice()
const busy = ref(false)
const building = ref<{ id: string; title: string } | null>(null)
const byHash = new Map(state.value!.inbox.map((f) => [f.hash, f]))

interface Row {
	key: string
	use: boolean
	productId: string
	name: string
	booth: BoothSuggestion | null
	label: string
	version: string
	vpm: boolean
	avatars: string[]
	packageName: string
	hashes: string[]
	error: string
	unbuildable: boolean
	releaseId?: string
}
const groups = new Map<string, Row>()
for (const hash of props.hashes) {
	const file = byHash.get(hash)
	if (!file) continue
	const { productId, booth, packageId, name, label, version, avatars, packageName } = file.suggestion
	const key = file.inspection.vpm ? hash : [productId ?? name, packageId, packageName, version].join("\n")
	const row = groups.get(key) ?? {
		key,
		use: !file.inspection.error,
		productId: productId ?? "",
		name,
		booth,
		label,
		version: version || (productId ? "" : FIRST_VERSION),
		vpm: !!file.inspection.vpm,
		avatars,
		packageName,
		hashes: [],
		error: file.inspection.error ?? "",
		unbuildable: false,
	}
	row.hashes.push(hash)
	groups.set(key, row)
}
const rows = ref([...groups.values()])
const valid = (row: Row) =>
	!!row.packageName.trim() &&
	!!(row.productId || row.name.trim()) &&
	(row.vpm ? !!row.version : isPlainVersion(row.version))
const targets = computed(() => rows.value.filter((r) => r.use && valid(r) && !r.unbuildable))
const blocked = computed(() => rows.value.filter((r) => r.use && r.unbuildable))
const storeOnly = (row: Row) =>
	isStoreOnly(
		row.hashes.map((hash) => {
			const { inspection } = byHash.get(hash)!
			return { kind: inspection.suggestedKind, inspection }
		}),
	)

async function run(unbuilt = false) {
	busy.value = true
	let count = 0
	const created = new Map<string, string>()
	const queue = unbuilt ? blocked.value : targets.value
	for (const [i, row] of queue.entries()) {
		try {
			const known = row.productId || created.get(row.name)
			if (!row.releaseId) {
				const { id, productId } = await api<{ id: string; productId: string }>("POST", "/releases", {
					...(known ? { productId: known } : { product: newProduct(row.name, row.booth) }),
					label: releaseTitle(row),
					version: row.version,
					packageName: row.vpm
						? byHash.get(row.hashes[0]!)!.inspection.vpm!.displayName || MAIN_PACKAGE
						: row.packageName,
					avatars: row.avatars,
					files: row.hashes.map((hash) => ({ hash, kind: byHash.get(hash)!.inspection.suggestedKind })),
				})
				row.releaseId = id
				created.set(row.name, productId)
			}
			building.value = {
				id: row.releaseId!,
				title: `${i + 1} / ${queue.length}　${byHash.get(row.hashes[0]!)!.name}`,
			}
			await api("POST", `/releases/${row.releaseId}/finalize`, { allowUnbuilt: unbuilt || storeOnly(row) })
			count++
			rows.value = rows.value.filter((r) => r !== row)
		} catch (error) {
			row.error = (error as Error).message
			row.unbuildable = isUnbuildable(error)
		}
	}
	building.value = null
	await refresh()
	busy.value = false
	if (count) toast(`${count}件を確定しました。`)
	if (!rows.value.length) batchHashes.value = null
}
function close() {
	if (busy.value) return
	if (rows.value.some((r) => r.releaseId)) toast("未確定の項目は下書きとして保存しました。")
	batchHashes.value = null
}
</script>

<template>
	<BaseModal title="一括登録" width="max-w-295" :hold="!!building" @close="close">
		<p class="note">
			ファイル名から生成した候補です。商品とバージョンを確認後に確定してください。ファイル名に表記がない新規の商品は
			{{ FIRST_VERSION }} として登録します。
		</p>
		<table v-columns="'batch'" class="list batch">
			<thead>
				<tr>
					<th data-width="28" />
					<th data-grow>ファイル</th>
					<th data-width="220">商品</th>
					<th data-width="130">
						パッケージ<HelpTip
							text="VCC・ALCOM に表示される単位です。アバターごとに内容が分かれる場合は、「しなの用」のように分割してください。"
						/>
					</th>
					<th data-width="180">対応アバター</th>
					<th data-width="110">
						元の表記<HelpTip text="販売ページやファイル名に記載されたバージョンの表記です。" />
					</th>
					<th data-width="110">バージョン<HelpTip :text="VERSION_TIP" /></th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in rows" :key="row.key">
					<td><UCheckbox v-model="row.use" aria-label="登録対象" :disabled="busy" /></td>
					<td>
						<div v-for="hash in row.hashes" :key="hash">{{ byHash.get(hash)!.name }}</div>
						<p v-if="row.error" class="problem">{{ row.error }}</p>
					</td>
					<td>
						<ProductSelect
							v-model="row.productId"
							:products="manual"
							aria-label="商品"
							:disabled="busy || !!row.releaseId"
						/>
						<UInput
							v-if="!row.productId"
							v-model="row.name"
							class="mt-1"
							aria-label="商品名"
							:disabled="busy || !!row.releaseId"
						/>
					</td>
					<td>
						<UInput
							v-model="row.packageName"
							class="w-full"
							aria-label="パッケージ"
							required
							:disabled="busy || row.vpm || !!row.releaseId"
						/>
					</td>
					<td>
						<TagInput
							v-model="row.avatars"
							label="対応アバター"
							:suggestions="avatarNames"
							:disabled="busy || !!row.releaseId"
						/>
					</td>
					<td>
						<UInput
							v-model="row.label"
							class="w-full"
							aria-label="元の表記"
							:disabled="busy || !!row.releaseId"
							@change="!row.vpm && (row.version = normalizeVersion(row.label) ?? row.version)"
						/>
					</td>
					<td>
						<UInput
							v-model="row.version"
							class="w-full"
							aria-label="バージョン"
							:readonly="row.vpm"
							:disabled="busy || !!row.releaseId"
							:color="valid(row) ? undefined : 'error'"
							:highlight="!valid(row)"
							:aria-invalid="!valid(row)"
						/>
					</td>
				</tr>
			</tbody>
		</table>
		<BuildConsole v-if="building" :source="`/releases/${building.id}/progress`" :title="building.title" />
		<template #footer>
			<UButton :disabled="busy" @click="close">閉じる</UButton><span class="spacer" />
			<UButton
				v-if="blocked.length"
				icon="i-lucide-archive"
				:variant="targets.length ? 'outline' : 'solid'"
				:disabled="busy"
				@click="run(true)"
				>Packages 導入不可の{{ blocked.length }}件を保管用に確定</UButton
			>
			<UButton
				v-if="targets.length || !blocked.length"
				icon="i-lucide-check"
				variant="solid"
				:loading="busy"
				:disabled="busy || !targets.length"
				@click="run()"
				>{{ targets.length }}件を確定</UButton
			>
		</template>
	</BaseModal>
</template>
