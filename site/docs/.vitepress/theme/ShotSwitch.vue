<script setup lang="ts">
import { withBase } from "vitepress"
import { ref } from "vue"
import AppShot from "./AppShot.vue"
import type { ShotItem } from "./landing"
import type { SectionId } from "./sections"

const { items } = defineProps<{
	id: SectionId
	title: string
	label: string
	link: string
	more: string
	items: readonly ShotItem[]
}>()
const current = ref(items[0]!.shot)
</script>

<template>
	<section :id="id" class="scene split">
		<div class="copy">
			<h2>{{ title }}</h2>
			<p><slot /></p>
			<div class="filters" role="group" :aria-label="label">
				<button
					v-for="item in items"
					:key="item.shot"
					type="button"
					:aria-pressed="current === item.shot"
					@mouseenter="current = item.shot"
					@focus="current = item.shot"
					@click="current = item.shot"
				>
					<b>{{ item.name }}</b><small>{{ item.text }}</small>
				</button>
			</div>
			<a :href="withBase(link)">{{ more }}</a>
		</div>
		<div class="stage">
			<AppShot
				v-for="item in items"
				:key="item.shot"
				:name="item.shot"
				:class="{ off: current !== item.shot }"
				:aria-hidden="current !== item.shot"
				:alt="item.alt"
			/>
		</div>
	</section>
</template>
