<script setup lang="ts">
import { SAMPLE } from "~/utils/mannequin"
import { MOTION_FILES } from "~/utils/motion/files"

const { attempt, toast } = useNotice()
const { listed, load } = useMotions()
const stage = useModelStage()
const { motion, playing, moving } = stage.motion
const mannequin = useMannequin(stage)
const loading = ref(false)
const openPage = (url: string) => attempt(() => api("POST", "/pages/open", { url }))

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
				<div class="sample">
					<ModelStage
						bare
						:stage="stage"
						:name="SAMPLE.name"
						label="見本のモデルを読み込んでいます"
						:problem="mannequin.problem.value"
					/>
					<p class="note">
						見本は {{ SAMPLE.maker }} の
						<UButton
							variant="link"
							size="xs"
							class="p-0"
							:title="SAMPLE.page"
							@click="openPage(SAMPLE.page)"
							>{{ SAMPLE.title }}</UButton
						>
						です。
						<UButton
							variant="link"
							size="xs"
							class="p-0"
							:title="SAMPLE.license"
							@click="openPage(SAMPLE.license)"
							>CC0 1.0</UButton
						>
						で公開されているモデルを同梱しています。動きを見やすくするため、飾りと一部の服を外し、インナーの形と色を変更しています。
					</p>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.motion-pref > div {
	container-type: inline-size;
}
.motion-panes {
	justify-self: stretch;
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
	align-items: start;
	gap: 16px;
}
.sample {
	position: sticky;
	top: calc(var(--page-top) + 8px);
	display: grid;
	gap: 6px;
}
.sample > .model {
	height: min(560px, calc(100vh - 280px));
	min-height: 280px;
	border: 1px solid var(--line);
	border-radius: 2px;
	overflow: hidden;
}
@container (max-width: 620px) {
	.motion-panes {
		grid-template-columns: minmax(0, 1fr);
	}
	.sample {
		display: contents;
	}
	.sample > .model {
		position: sticky;
		order: -2;
		top: var(--page-top);
		z-index: 2;
		height: 300px;
	}
	.sample > .note {
		order: -1;
	}
	.sample :deep(.tools) {
		display: none;
	}
}
</style>
