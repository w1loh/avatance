<script setup lang="ts">
import AppShot from "./AppShot.vue"

const rows = [
	[0, "Assets"],
	[1, "セーラー服セット"],
	[2, "Model.fbx"],
	[2, "Prefab"],
] as const
</script>

<template>
	<div class="unity-figure">
		<figure class="unity-source">
			<figcaption><b>Avatance</b>導入先と unitypackage を選択</figcaption>
			<AppShot name="project-add" alt="導入先のプロジェクト、商品、unitypackage を選択する Assets 導入の画面" />
		</figure>
		<div class="hop send"><span>内容を確認</span><i /><small>導入先で切替</small></div>
		<figure class="unity-target">
			<figcaption><b>Unity で起動中</b>まとめて送信し「Import」</figcaption>
			<div class="unity-window" role="img" aria-label="Unity の導入確認画面の模式図">
				<header>Import Unity Package<small>模式図</small></header>
				<ul>
					<li v-for="[depth, name] in rows" :key="name" :style="{ '--depth': depth }"><i />{{ name }}</li>
				</ul>
				<footer><span>Cancel</span><span class="go">Import</span></footer>
			</div>
		</figure>
		<span class="or">または</span>
		<figure class="unity-target">
			<figcaption><b>終了済み</b>ファイルを比較して「導入」</figcaption>
			<AppShot name="project-plan" alt="内容の異なるファイルを上書きするかを選択する確認画面" />
		</figure>
	</div>
</template>
