<script setup lang="ts">
import { isNewer } from "~~/shared/types"
import { version } from "../../package.json"

const { info, checking } = useUpdate()
const label = (v: string) => (v === version ? "使用中" : isNewer(v, version) ? "新しいバージョン" : "")
</script>

<template>
	<div class="pref">
		<h3>Change Log</h3>
		<div class="change-log">
			<FoldSection
				v-for="(r, i) in info?.releases"
				:key="r.version"
				:open="i === 0 || isNewer(r.version, version)"
			>
				<template #title
					><span>バージョン {{ r.version }}<small>{{ formatDate(r.date) }}</small></span
					><span v-if="label(r.version)" class="badge">{{ label(r.version) }}</span></template
				>
				<ReleaseNotes v-if="r.notes" :text="r.notes" />
				<p v-else class="note">変更点の記載はありません。</p>
			</FoldSection>
			<p v-if="!info?.releases.length" class="note">
				{{
					checking
						? "確認しています。"
						: info
							? "公開しているバージョンはまだありません。"
							: "更新を確認すると、変更点の一覧を表示します。"
				}}
			</p>
		</div>
	</div>
</template>
