<script setup lang="ts">
import { useData, withBase } from "vitepress"

const { frontmatter } = useData()
</script>

<template>
	<footer v-if="frontmatter.layout !== 'page'" class="site-footer">
		<div>
			<p>
				Avatance は、個人が開発する非公式のアプリです。ALCOM、VRChat
				とは一切関係がありません。VRChat、BOOTH、Unity などの名称は各権利者の商標または登録商標です。
			</p>
			<nav aria-label="作者と資料">
				<span>作者: w1loh</span>
				<a href="https://dev.w1loh.com">ウェブサイト</a>
				<a href="mailto:dev@w1loh.com">メール</a>
				<a href="https://mixi.social/@w1loh">mixi2</a>
				<a :href="withBase('/reference/about')">非公式の表記とライセンス</a>
			</nav>
		</div>
	</footer>
</template>
