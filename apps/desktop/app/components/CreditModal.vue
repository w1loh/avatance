<script setup lang="ts">
import type { Board } from "~~/shared/board"
import type { Credits } from "~~/shared/types"

const props = defineProps<{ projectId: string }>()
const emit = defineEmits<{ close: [] }>()
const { tryRead, toast } = useNotice()
const { sendCredits } = useUnity()
const copy = useCopy()
const credits = shallowRef<Credits | null>(null)
const rows = computed(() => (credits.value ? creditRows(credits.value) : []))
const { marked, markedIds, allMarked, mark, toggleAll } = useMarked(() => rows.value.map((r) => r.key))
const { entries, extras, load, add, edit, remove } = useCreditExtras(props.projectId)
const chosen = computed(() => [...rows.value.filter((r) => markedIds.value.has(r.key)), ...extraRows(extras.value)])
const dropped = computed(() => rows.value.filter((r) => r.credit === "required" && !markedIds.value.has(r.key)))
const board = useTemplateRef<{ build: () => Promise<Board> }>("board")
const sending = ref(false)
const subtitle = ref("")

onMounted(async () => {
	const result = await tryRead(() => api<Credits>("GET", `/projects/${props.projectId}/credits`))
	if (!result.ok) return emit("close")
	credits.value = result.value
	subtitle.value = result.value.project
	load(result.value.extras)
	marked.value = rows.value.filter((r) => !isSdk(r)).map((r) => r.key)
})

async function copyMarkdown() {
	if (await copy(creditMarkdown(chosen.value))) toast("コピーしました。")
}
const saveMarkdown = () => saveFile(`${credits.value!.project} クレジット.md`, creditMarkdown(chosen.value))
async function send() {
	sending.value = true
	const built = await tryRead(() => board.value!.build())
	if (built.ok) await sendCredits(props.projectId, built.value)
	sending.value = false
}
</script>

<template>
	<BaseModal title="クレジットを作成" width="max-w-280" @close="emit('close')">
		<p v-if="!credits" class="empty">読み込んでいます。</p>
		<div v-else class="credits">
			<div class="pick">
				<template v-if="rows.length">
					<SelectAllCheck :state="allMarked" @toggle="toggleAll" />
					<CreditList class="found" :rows="rows" :marked="markedIds" @mark="mark" />
				</template>
				<p v-else class="note">照合で見つかった商品やパッケージはありません。</p>
				<CreditExtras :entries="entries" @add="add" @edit="edit" @remove="remove" />
			</div>
			<div class="preview">
				<CreditBoard ref="board" :title="subtitle.trim()" :rows="chosen" />
				<FieldRow label="配色"><BoardColorPicker /></FieldRow>
				<FieldRow label="サブタイトル"
					><UInput v-model="subtitle" maxlength="100" placeholder="空欄で非表示"
				/></FieldRow>
				<p class="note">
					「Unity に導入」は、スクロールできるボードの prefab を Assets/Avatance/Credits
					に追加します。シーンに置いて使用してください。フォントにない文字は Unity では □ で表示し、VRChat
					では補って表示します。
				</p>
			</div>
		</div>
		<template #footer>
			<p v-if="dropped.length" class="note warn">
				クレジット表記が必要な商品を{{ dropped.length }}件外しています。
			</p>
			<UButton class="ml-auto" icon="i-lucide-copy" :disabled="!chosen.length" @click="copyMarkdown"
				>Markdown をコピー</UButton
			>
			<UButton icon="i-lucide-download" :disabled="!chosen.length" @click="saveMarkdown">Markdown を保存</UButton>
			<UButton icon="i-lucide-cuboid" variant="solid" :disabled="!chosen.length" :loading="sending" @click="send"
				>Unity に導入</UButton
			>
		</template>
	</BaseModal>
</template>

<style scoped>
.credits {
	display: grid;
	grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
	gap: 16px;
}
.pick {
	display: flex;
	flex-direction: column;
	gap: 8px;
	max-height: 60vh;
}
.found {
	flex: 0 1 auto;
	min-height: 120px;
	overflow: auto;
}
.preview {
	display: grid;
	align-content: start;
	gap: 8px;
}
.warn {
	color: var(--warn);
}
</style>
