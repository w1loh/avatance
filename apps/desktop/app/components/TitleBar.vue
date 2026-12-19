<script setup lang="ts">
import { version } from "../../package.json"

const { state, products } = useSync()
const { view, go } = useNav()
const { query, scope, filters, avatarAliases, toggle: toggleFilter } = useFilters()
const { name: themeName, icon: themeIcon, nextName, toggle } = useTheme()
const { native, maximized, minimize, toggleMaximize, close, install } = useWindow()
const { stack } = useModals()
const search = useTemplateRef("search")
const open = ref(false)
const scopes = Object.entries(SCOPES).map(([value, label]) => ({ label, value: value as keyof typeof SCOPES }))
const active = ref(-1)
const update = useUpdate()
function about() {
	go("about")
	void update.check()
}

let uninstall: (() => void) | undefined
onMounted(() => {
	uninstall = install(() => {
		if (stack.value.length) return
		search.value!.inputRef!.focus()
		search.value!.inputRef!.select()
	})
})
onBeforeUnmount(() => uninstall?.())
watch(query, (text) => {
	active.value = -1
	open.value = !!text
	if (text && !["all", "trash"].includes(view.value)) go("all")
})

type Suggestion = { kind: string; name: string; pick: () => void }
const suggestions = computed<Suggestion[]>(() => {
	const text = foldText(query.value.trim())
	if (!text || !state.value) return []
	const live = products.value.filter((p) => !p.deletedAt)
	const facet = (key: "avatars" | "tags" | "shops") =>
		[...new Set(live.flatMap((p) => (key === "shops" ? [p.shop].filter(Boolean) : p[key])))]
			.filter((name) => !filters[key].includes(name))
			.map((name) => ({
				kind: FACETS[key],
				name,
				pick: () => {
					toggleFilter(key, name)
					go("all")
				},
			}))
	const folders = state.value.folders.map((f) => ({ kind: "フォルダ", name: f.name, pick: () => go("all", f.id) }))
	return [...facet("avatars"), ...facet("tags"), ...facet("shops"), ...folders]
		.filter((s) =>
			[s.name, ...(s.kind === FACETS.avatars ? (avatarAliases.value.get(s.name) ?? []) : [])].some((n) =>
				foldText(n).includes(text),
			),
		)
		.sort((a, b) => Number(foldText(b.name).startsWith(text)) - Number(foldText(a.name).startsWith(text)))
		.slice(0, 8)
})
function pick(item: Suggestion) {
	item.pick()
	query.value = ""
	open.value = false
}
function key(event: KeyboardEvent) {
	if (isComposing(event)) return
	const { length } = suggestions.value
	if (length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
		event.preventDefault()
		open.value = true
		active.value =
			event.key === "ArrowDown" ? (active.value + 1) % length : (active.value <= 0 ? length : active.value) - 1
	} else if (event.key === "Enter") {
		const item = open.value && suggestions.value[active.value]
		if (item) pick(item)
		open.value = false
	} else if (event.key === "Escape" && open.value && length) {
		event.preventDefault()
		open.value = false
	}
}
</script>

<template>
	<header class="titlebar" data-tauri-drag-region>
		<span class="app-name" data-tauri-drag-region
			><i class="logo" />Avatance<button
				class="app-version"
				:title="`バージョン ${version}（クリックで更新を確認）`"
				:aria-label="`バージョン ${version}。クリックで About を開き、更新を確認`"
				@click="about"
			>
				{{ version }}
			</button></span
		>
		<div class="search" :inert="!!stack.length">
			<UFieldGroup class="w-full">
				<SelectField v-model="scope" aria-label="検索対象" class="w-32 text-muted" :items="scopes" />
				<UInput
					ref="search"
					v-model="query"
					type="search"
					icon="i-lucide-search"
					:placeholder="`${scope === 'all' ? '商品' : SCOPES[scope]}を検索`"
					title="空白で区切ると、すべての語句を含む商品を表示します。先頭に - を付けた語句は除外します。"
					aria-label="商品を検索"
					role="combobox"
					aria-controls="suggestions"
					:aria-expanded="open && !!suggestions.length"
					:aria-activedescendant="active >= 0 ? `suggestion-${active}` : undefined"
					@keydown="key"
					@focus="open = !!query"
					@blur="open = false"
				/>
			</UFieldGroup>
			<ul v-if="open && suggestions.length" id="suggestions" role="listbox" aria-label="絞り込みの候補">
				<li
					v-for="(s, i) in suggestions"
					:id="`suggestion-${i}`"
					:key="s.kind + s.name"
					role="option"
					:aria-selected="i === active"
					@mousedown.prevent
					@click="pick(s)"
				>
					<span>{{ s.name }}</span><small>{{ s.kind }}</small>
				</li>
			</ul>
		</div>
		<div class="window-buttons">
			<button
				class="theme"
				:title="`テーマ：${themeName}（クリックで${nextName}に切替）`"
				:aria-label="`テーマ：${themeName}。クリックで${nextName}に切替`"
				@click="toggle"
			>
				<UIcon :name="themeIcon" class="size-4" />
			</button>
			<template v-if="native">
				<button aria-label="最小化" @click="minimize"><GlyphIcon name="minimize" /></button>
				<button :aria-label="maximized ? '元のサイズに戻す' : '最大化'" @click="toggleMaximize">
					<GlyphIcon :name="maximized ? 'restore' : 'maximize'" />
				</button>
				<button class="close" aria-label="閉じる" @click="close"><GlyphIcon name="close" /></button>
			</template>
		</div>
	</header>
</template>
