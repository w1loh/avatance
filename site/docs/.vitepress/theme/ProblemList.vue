<script setup lang="ts">
import { withBase } from "vitepress"
import { ref } from "vue"
import AppShot from "./AppShot.vue"
import { problems } from "./landing"

const current = ref(0)
</script>

<template>
	<section id="problems" class="scene problems">
		<div class="copy">
			<h2>解決する課題</h2>
			<ul role="group" aria-label="課題">
				<li v-for="(p, i) in problems" :key="p.link">
					<button
						type="button"
						:aria-pressed="current === i"
						@mouseenter="current = i"
						@focus="current = i"
						@click="current = i"
					>
						<span>{{ p.before }}</span><i aria-hidden="true" />
					</button>
				</li>
			</ul>
		</div>
		<div class="stage">
			<figure v-for="(p, i) in problems" :key="p.link" :class="{ off: current !== i }" :inert="current !== i">
				<AppShot :name="p.shot" :alt="p.alt" />
				<figcaption>
					<a :href="withBase(p.link)">{{ p.after }}</a>
				</figcaption>
			</figure>
		</div>
	</section>
</template>
