<script setup lang="ts">
import { ja } from "@nuxt/ui/locale"

const sync = useSync()
const { state, offline, silent, products } = sync
const { view, selected, projectId, settingsTab, go } = useNav()
const { releaseRequest, batchHashes, installRequest, offerId, registeredId } = useRequests()
const { toast, useNotices } = useNotice()
const seller = useSeller()
const { take, receive, uploading } = useIntake()
watchReveal()
const docked = computed(
	() =>
		(["all", "check"].includes(view.value) && products.value.some((p) => !p.deletedAt)) ||
		(view.value === "trash" && products.value.some((p) => p.deletedAt)) ||
		(view.value === "indexes" && !!state.value?.indexes.length) ||
		(view.value === "seller" && seller.tab.value === "items" && !!seller.data.value?.items.length) ||
		(view.value === "projects" && !!projectId.value),
)
const update = useUpdate()
watch(
	() => state.value?.settings.checkUpdates,
	(enabled) => enabled && update.startup(),
	{ immediate: true },
)
const { stack, question } = useModals()
const dragging = ref(false)
let depth = 0

const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files")
function enter(event: DragEvent) {
	if (!hasFiles(event)) return
	depth++
	dragging.value = true
}
function leave(event: DragEvent) {
	if (hasFiles(event) && --depth <= 0) endDrag()
}
function endDrag() {
	depth = 0
	dragging.value = false
}
async function drop(event: DragEvent) {
	endDrag()
	if (!hasFiles(event) || event.defaultPrevented) return
	event.preventDefault()
	const { files: dropped, folder } = await droppedFiles(event.dataTransfer!)
	if (!dropped.length) return toast("ZIP と unitypackage が見つかりません。", true)
	return take(dropped, folder)
}

function escape(event: KeyboardEvent) {
	if (event.key !== "Escape" || stack.value.length || isComposing(event)) return
	if (document.querySelector("[role=dialog], [role=menu], [role=listbox]")) return
	if ((event.target as HTMLElement).closest("input:not(.row-check), textarea")) return
	setTimeout(() => {
		if (!event.defaultPrevented) selected.value = null
	})
}
async function openCards() {
	const { cards } = window as unknown as { cards?: string[] }
	for (const path of cards?.splice(0) ?? []) await receive(path)
}

useNotices(useToast())
useScrollbars()
onMounted(() => {
	sync.start()
	openCards()
	addEventListener("cards", openCards)
	addEventListener("keydown", escape)
})
onBeforeUnmount(() => {
	removeEventListener("cards", openCards)
	removeEventListener("keydown", escape)
	sync.stop()
})
watch(
	() => state.value?.offers,
	(offers, before) => {
		const added = offers?.filter((o) => !before?.some((b) => b.packageId === o.packageId)) ?? []
		if (before && added.length && !offerId.value && !stack.value.length) offerId.value = added[0]!.packageId
	},
)
watch(silent, (value) => {
	if (!value) return
	silent.value = false
	toast("ブラウザの拡張から応答がありません。拡張が有効か、BOOTH にログイン済みか確認してください。", true, {
		label: "設定を開く",
		run: () => {
			go("settings")
			settingsTab.value = "link"
		},
	})
})
const offer = computed(() => state.value?.offers.find((o) => o.packageId === offerId.value))
watch([view, projectId, settingsTab], scrollMainToTop)
</script>

<template>
	<UApp
		:locale="ja"
		portal="#modals"
		:tooltip="{ delayDuration: 500 }"
		:toaster="{
			position: 'bottom-right',
			expand: true,
			ui: { viewport: 'pointer-events-none bottom-14', base: 'inset-x-auto right-0 w-fit max-w-full' },
		}"
	>
		<div
			class="window"
			spellcheck="false"
			@dragenter="enter"
			@dragover="hasFiles($event) && $event.preventDefault()"
			@dragleave="leave"
			@drop="drop"
		>
			<TitleBar />
			<div class="shell" :class="{ docked }" :inert="!!stack.length">
				<SideNav />
				<main>
					<p v-if="offline" class="banner error" role="alert">{{ offline }}</p>
					<WaitingList />
					<template v-if="state">
						<InboxView v-if="view === 'inbox'" />
						<CheckView v-else-if="view === 'check'" />
						<ProjectsView v-else-if="view === 'projects'" />
						<FittingView v-else-if="view === 'fitting'" />
						<SetView v-else-if="view === 'set'" />
						<IndexesView v-else-if="view === 'indexes'" />
						<SellerView v-else-if="view === 'seller'" />
						<AboutView v-else-if="view === 'about'" />
						<SettingsView v-else-if="view === 'settings'" />
						<ProductsView v-else />
					</template>
				</main>
				<ProductPanel v-if="state && selected" :id="selected" />
				<SellerPanel
					v-else-if="view === 'seller' && docked && seller.variant.value"
					:key="seller.variant.value.id"
					:variant="seller.variant.value"
				/>
				<aside v-else-if="state && docked" class="panel vacant">
					<p>{{ view === "seller" ? "バリエーション" : "商品" }}を選択すると、ここに詳細を表示します。</p>
				</aside>
			</div>
			<IdlePortraits v-if="state" />
			<div id="modals" />
			<ReleaseModal v-if="state && releaseRequest" />
			<BatchModal v-if="state && batchHashes" :hashes="batchHashes" />
			<InstallModal v-if="state && installRequest" />
			<OfferModal v-if="offer" :key="offer.packageId" :offer="offer" />
			<RegisteredModal v-if="state && registeredId && !offer" :key="registeredId" />
			<ConfirmModal v-if="question" :question="question" />
			<div v-if="dragging" class="drop-cover"><p>ここにドロップして追加</p></div>
			<p v-if="uploading" class="uploading" role="status">
				追加中（{{ uploading.done }} / {{ uploading.total }}）
			</p>
		</div>
	</UApp>
</template>
