<script setup lang="ts">
import { MOTION_FILES } from "~/utils/motion/read"

const { attempt, toast } = useNotice()
const { listed, load } = useMotions()
const stage = useModelStage()
const { motion, playing, moving } = stage.motion
const mannequin = useMannequin(stage)
const loading = ref(false)

async function add(files: File[]) {
	loading.value = true
	const ids: string[] = []
	for (const file of files) {
		const added = await attempt(() => load(file))
		if (added.ok) ids.push(...added.value)
	}
	loading.value = false
	if (!ids.length) return
	motion.value = ids[0]!
	toast(`${ids.length}件の動きを追加しました。`)
}
function play(id: string) {
	if (motion.value !== id) motion.value = id
	else if (moving.value) playing.value = !playing.value
}
watch(listed, (all) => {
	if (motion.value && !all.some(({ id }) => id === motion.value)) motion.value = null
})
onMounted(async () => {
	await mannequin.load()
	motion.value ??= "idle"
})
</script>

<template>
	<div class="pref motion-pref">
		<h3>
			モーションプレビュー<HelpTip
				text="モデルのプレビューと試着室で選択できる姿勢と動きです。左端をドラッグするか、選択して上下の矢印キーを押すと並べ替えます。最初から入っている項目は非表示に、追加した項目は削除にできます。"
			/>
		</h3>
		<div>
			<FileButton :accept="MOTION_FILES.join(',')" :loading="loading" @choose="add">動きを読み込み</FileButton>
			<p class="note">対応している形式は {{ MOTION_FILES.join("、") }} です。</p>
			<div class="motion-panes">
				<MotionList :shown="motion" :playing="playing" @play="play" />
				<ModelStage
					bare
					:stage="stage"
					name="茜犬"
					label="見本のモデルを読み込んでいます"
					:problem="mannequin.problem.value"
				/>
			</div>
		</div>
	</div>
</template>
