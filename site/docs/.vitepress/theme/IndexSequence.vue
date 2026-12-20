<script setup lang="ts">
const actors = [
	["販売者", ""],
	["Cloudflare など", "看板"],
	["BOOTH", "ロッカー"],
	["Avatance", "購入者の PC"],
	["VCC・ALCOM", "購入者の PC"],
] as const
const phases = [
	{
		name: "公開",
		steps: [
			[0, 2, "新しいバージョンの ZIP を登録"],
			[0, 1, "バージョンと照合用の値に署名し、index.json に掲載"],
		],
	},
	{
		name: "確認",
		steps: [
			[3, 1, "1日1回、index.json を取得し、署名を検証"],
			[3, 4, "新しいバージョンを一覧に追加し、Windows で通知"],
		],
	},
	{
		name: "更新",
		steps: [
			[4, 3, "更新の操作によりパッケージを要求"],
			[3, 2, "ブラウザで対象のファイルを開く"],
			[2, 3, "拡張がダウンロードを検知し、ZIP を登録"],
			[3, 3, "照合用の値と比較し、パッケージを組立"],
			[3, 4, "パッケージを提供"],
		],
	},
] as const
const number = (phase: number, step: number) =>
	phases.slice(0, phase).reduce((n, p) => n + p.steps.length, 0) + step + 1
</script>

<template>
	<div class="sequence">
		<div class="sequence-head" aria-hidden="true">
			<span v-for="[name, role] in actors" :key="name"><b>{{ name }}</b><small>{{ role }}</small></span>
		</div>
		<div v-for="(phase, i) in phases" :key="phase.name" class="phase">
			<b>{{ phase.name }}</b>
			<ol :start="number(i, 0)">
				<li v-for="([from, to, text], j) in phase.steps" :key="j">
					<em aria-hidden="true">{{ number(i, j) }}</em>
					<p>{{ text }}<small>{{ actors[from][0] }}{{ from === to ? "" : ` → ${actors[to][0]}` }}</small></p>
					<div class="track" aria-hidden="true">
						<i
							:class="from === to ? 'self' : to > from ? 'right' : 'left'"
							:style="{
								left: `${(Math.min(from, to) + 0.5) * 20}%`,
								width: from === to ? undefined : `${Math.abs(to - from) * 20}%`,
							}"
						/>
					</div>
				</li>
			</ol>
		</div>
	</div>
</template>
