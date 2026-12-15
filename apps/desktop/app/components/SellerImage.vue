<script setup lang="ts">
defineProps<{ src: string | null }>()
const emit = defineEmits<{ change: [image: string | null] }>()
const { tryRead } = useNotice()

async function choose(file: File) {
	const image = await tryRead(() => toThumbnail(file))
	if (image.ok) emit("change", image.value)
}
</script>

<template>
	<div class="seller-image">
		<label class="thumb"
			><img v-if="src" :src="src" alt="" /><UIcon v-else name="i-lucide-image" /><ImageInput @choose="choose"
		/></label>
		<div>
			<p class="note">
				{{
					src ? "クリックで変更できます。" : "クリックして画像を選択してください。"
				}}すべてのバリエーションに共通で、購入者の一覧に表示します。反映には書き出しと公開が必要です。
			</p>
			<UButton v-if="src" icon="i-lucide-x" @click="emit('change', null)">画像を解除</UButton>
		</div>
	</div>
</template>
