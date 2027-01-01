<script setup lang="ts">
import { MOTION_FILES } from "~/utils/motion/read"

const { attempt, toast } = useNotice()
const { listed, load, arrangeMotions, showMotion, renameMotion, removeMotion } = useMotions()
const { ids, dragged, start, hold, over, drop, end, press } = useReorder(
	() => listed.value.map(({ id }) => id),
	arrangeMotions,
)
const rows = computed(() => {
	const known = new Map(listed.value.map((motion) => [motion.id, motion]))
	return ids.value.flatMap((id) => known.get(id) ?? [])
})
const loading = ref(false)

async function add(files: File[]) {
	loading.value = true
	let count = 0
	for (const file of files) {
		const added = await attempt(() => load(file))
		if (added.ok) count += added.value.length
	}
	loading.value = false
	if (count) toast(`${count}件の動きを追加しました。`)
}
</script>

<template>
	<div class="pref" @dragover="hold" @drop="drop">
		<h3>
			姿勢と動き<HelpTip
				text="モデルのプレビューと試着室で選択できる姿勢と動きです。左端をドラッグするか、選択して上下の矢印キーを押すと並べ替えます。最初から入っている項目は非表示に、追加した項目は削除にできます。"
			/>
		</h3>
		<div>
			<FileButton :accept="MOTION_FILES.join(',')" :loading="loading" @choose="add">動きを読み込み</FileButton>
			<p class="note">対応している形式は {{ MOTION_FILES.join("、") }} です。</p>
			<ul class="motion-list">
				<li
					v-for="(m, i) in rows"
					:key="m.id"
					:class="{ dragged: m.id === dragged, off: m.hidden }"
					@dragover="over(m.id)"
				>
					<UButton
						icon="i-lucide-grip-vertical"
						variant="ghost"
						class="handle"
						draggable="true"
						:aria-label="`「${m.label}」を並べ替え（${rows.length}件中${i + 1}番目）`"
						@dragstart="start($event, m.id)"
						@dragend="end"
						@keydown="press($event, m.id)"
					/>
					<DraftInput
						v-if="m.own"
						variant="ghost"
						class="name"
						:value="m.label"
						maxlength="100"
						:aria-label="`「${m.label}」の名前`"
						@change="renameMotion(m, $event)"
						@keydown.enter="!isComposing($event) && ($event.target as HTMLElement).blur()"
					/>
					<span v-else class="name">{{ m.label }}</span>
					<UButton
						v-if="m.own"
						icon="i-lucide-trash-2"
						variant="ghost"
						:aria-label="`「${m.label}」を削除`"
						@click="removeMotion(m)"
						>削除</UButton
					>
					<UButton
						v-else
						:icon="m.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'"
						variant="ghost"
						:aria-label="`「${m.label}」を${m.hidden ? '再表示' : '非表示'}`"
						@click="showMotion(m, m.hidden)"
						>{{ m.hidden ? "再表示" : "非表示" }}</UButton
					>
				</li>
			</ul>
		</div>
	</div>
</template>
