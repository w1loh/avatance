<script setup lang="ts">
import type { LicenseList } from "~~/shared/types"

const { attempt } = useNotice()
const list = ref<LicenseList>({ components: [], texts: [] })
const text = ref("")
const loaded = ref<boolean | null>(null)
const shown = ref<LicenseList["components"][number] | null>(null)
const found = computed(() =>
	list.value.components.filter((c) => foldText(`${c.name} ${c.license}`).includes(foldText(text.value.trim()))),
)

onMounted(() =>
	attempt(async () => {
		list.value = await api<LicenseList>("GET", "/licenses")
	}).then(() => (loaded.value = list.value.components.length > 0)),
)
</script>

<template>
	<div class="pref">
		<h3>
			使用ライブラリと素材<HelpTip
				text="Avatance に含まれるソフトウェアと素材、そのライセンスです。クリックすると全文を表示します。"
			/>
		</h3>
		<div class="definitions">
			<div class="row dictionary-search">
				<UInput
					v-model="text"
					type="search"
					icon="i-lucide-search"
					placeholder="名前またはライセンスで検索"
					aria-label="使用ライブラリと素材を検索"
				/><small class="flex-none">{{ found.length }}件</small>
			</div>
			<ul v-if="found.length">
				<li v-for="c in found" :key="`${c.name} ${c.version}`">
					<button type="button" class="avatar-entry" :title="c.license" @click="shown = c">
						<span>{{ c.name }}<small>{{ c.version }}</small></span
						><small class="license">{{ c.license }}</small>
					</button>
				</li>
			</ul>
			<p v-else-if="loaded !== null" class="note">
				{{ text ? "一致する項目がありません。" : "一覧を読み込めません。" }}
			</p>
		</div>
	</div>
	<BaseModal v-if="shown" :title="`${shown.name} ${shown.version}`" width="max-w-200" @close="shown = null">
		<p class="note">
			{{ shown.license }}<template v-if="shown.url"><br /><PageLink :url="shown.url" /></template>
		</p>
		<pre><LinkedText :text="list.texts[shown.text] ?? ''" /></pre>
	</BaseModal>
</template>
