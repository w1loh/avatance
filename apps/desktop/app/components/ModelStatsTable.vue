<script setup lang="ts">
import { countLabel, rankOf, SYNC_LIMIT, totalStats, type RankedStat, type StatSource } from "~/utils/stats"

const props = defineProps<{ sources: StatSource[]; modelOnly?: boolean }>()
const ROWS: [RankedStat, string][] = [
	["triangles", "ポリゴン数"],
	["skinned", "スキンメッシュ"],
	["basic", "メッシュ"],
	["slots", "マテリアルスロット"],
]
const TIP =
	"prefab とモデルから数えた目安です。非表示の部品も VRChat の計算に含まれるため、合計に加えています。最適化ツールによる削減など、アップロード時の変更は反映しません。判定は項目ごとの基準で、アバター全体のランクではありません。読み取れない部品がある場合は、数の後ろに「〜」を付け、判定を表示しません。"
const SYNC_TIP =
	"VRChat の Expression Parameters と Modular Avatar の設定から数えた目安です。「〜」は、VRCFury など、アップロード時に増える設定があることを示します。"
const totals = computed(() => totalStats(props.sources))
const ranks = (key: RankedStat) => {
	const { missing, [key]: value } = totals.value
	return missing ? { pc: null, mobile: null } : { pc: rankOf(key, "pc", value), mobile: rankOf(key, "mobile", value) }
}
const rows = computed(() =>
	ROWS.map(([key, label]) => ({
		key,
		label,
		value: countLabel(totals.value[key], totals.value.missing),
		...ranks(key),
	})),
)
const over = computed(() => totals.value.bits > SYNC_LIMIT)
</script>

<template>
	<div class="stats">
		<p v-if="totals.missing" class="problem" role="status">
			{{ totals.missing }}個の部品を読み取れないため、表示と数に含めていません。実際の値は大きくなります。
		</p>
		<table>
			<thead>
				<tr>
					<th scope="col">負荷の目安<HelpTip :text="TIP" /></th>
					<th scope="col">数</th>
					<th scope="col">PC</th>
					<th scope="col">モバイル</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in rows" :key="row.key">
					<th scope="row">{{ row.label }}</th>
					<td>{{ row.value }}</td>
					<td data-on="PC"><RankMark v-if="row.pc" :rank="row.pc" /> {{ row.pc ?? "—" }}</td>
					<td data-on="モバイル">
						<RankMark v-if="row.mobile" :rank="row.mobile" /> {{ row.mobile ?? "—" }}
					</td>
				</tr>
				<tr v-if="!modelOnly">
					<th scope="row">同期パラメーター<HelpTip :text="SYNC_TIP" /></th>
					<td colspan="3" :class="{ over }">
						{{ countLabel(totals.bits, totals.dynamic) }} / {{ SYNC_LIMIT }} bit
					</td>
				</tr>
			</tbody>
		</table>
		<p v-if="totals.visible !== totals.triangles" class="note">
			表示中の部品のみの場合は{{ countLabel(totals.visible, totals.missing) }}ポリゴンです。
		</p>
	</div>
</template>

<style scoped>
.stats {
	container-type: inline-size;
	font-size: 12px;
	font-variant-numeric: tabular-nums;
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 3px 0 3px 8px;
		border-bottom: 1px solid var(--line);
		font-weight: normal;
		text-align: right;
		white-space: nowrap;
	}
	th:first-child {
		padding-left: 0;
		text-align: left;
	}
	thead th {
		color: var(--muted);
	}
	.over {
		color: var(--warn);
	}
	.note {
		margin-top: 6px;
	}
	@container (max-width: 320px) {
		tr {
			display: flex;
			flex-wrap: wrap;
			justify-content: space-between;
			gap: 0 8px;
			padding: 3px 0;
			border-bottom: 1px solid var(--line);
		}
		th,
		td {
			padding: 0;
			border: 0;
		}
		thead th:not(:first-child) {
			display: none;
		}
		tr:not(:last-child) th {
			flex: 1 0 calc(100% - 70px);
		}
		td[colspan] {
			margin-left: auto;
		}
		[data-on] {
			color: var(--muted);
			&::before {
				content: attr(data-on) " ";
			}
		}
	}
}
</style>
