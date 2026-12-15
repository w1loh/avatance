<script setup lang="ts">
defineProps<{ question: Question }>()
const { answer } = useModals()
</script>

<template>
	<BaseModal :title="question.choose ? '導入先の選択' : '確認'" @close="answer(false)">
		<p>{{ question.text }}</p>
		<ul v-if="question.list" class="projects">
			<li v-for="name in question.list" :key="name">
				<UIcon name="i-lucide-package" />
				<div>{{ name }}</div>
			</li>
		</ul>
		<ul v-if="question.projects" class="projects">
			<li v-for="(project, i) in question.projects" :key="i">
				<UIcon name="i-lucide-cuboid" />
				<div>
					{{ project.name || "名称不明のプロジェクト" }}<small v-if="project.path">{{ project.path }}</small>
				</div>
				<UButton v-if="question.choose" :aria-label="`${project.name} に導入`" @click="answer(project)"
					>導入</UButton
				>
			</li>
		</ul>
		<template #footer>
			<UButton class="ml-auto" autofocus @click="answer(false)">キャンセル</UButton>
			<UButton
				v-if="!question.choose"
				variant="solid"
				:color="question.danger ? 'error' : 'neutral'"
				@click="answer(true)"
				>{{ question.action }}</UButton
			>
		</template>
	</BaseModal>
</template>
