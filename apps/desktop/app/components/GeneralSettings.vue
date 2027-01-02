<script setup lang="ts">
const { state } = useSync()
const { attempt } = useNotice()
const save = (patch: Record<string, unknown>) => attempt(() => api("POST", "/settings", patch))
const reminders = [
	{ label: "通知しない", value: 0 },
	...[14, 30, 60, 90].map((value) => ({ label: `${value}日`, value })),
]
</script>

<template>
	<div class="pref">
		<h3>追加と表示</h3>
		<div>
			<CheckField
				:model-value="state!.settings.moveDownloads"
				label="拡張で受信したファイルを追加後にダウンロードフォルダから削除"
				tip="アプリに複製を保存した後、ダウンロードフォルダのファイルを削除します。無効の場合は両方に残ります。"
				@update:model-value="save({ moveDownloads: $event })"
			/>
			<CheckField
				:model-value="state!.settings.blurAdult"
				label="R-18 の商品の画像をぼかす"
				tip="商品の詳細で「R-18 の商品」を有効にしたものが対象です。"
				@update:model-value="save({ blurAdult: $event })"
			/>
			<CheckField
				:model-value="state!.settings.seller"
				label="販売者の機能を使用"
				tip="自分の商品の更新情報を作成する機能です。購入した素材の管理には不要です。有効にすると、左の一覧に「販売者」を表示します。"
				@update:model-value="save({ seller: $event })"
			/>
			<div class="row">
				<span
					>長期間未確認の商品を通知<HelpTip
						text="指定した日数以上、更新を確認していない商品がある場合に、Windows の通知で案内します。" /></span
				><SelectField
					class="w-32"
					aria-label="長期間未確認の商品を通知"
					:items="reminders"
					:model-value="state!.settings.remindDays"
					@update:model-value="save({ remindDays: $event })"
				/>
			</div>
		</div>
	</div>
	<div class="pref">
		<h3>プロジェクト</h3>
		<div>
			<CheckField
				:model-value="state!.settings.autoScan"
				label="使っていないときにプロジェクトを自動で照合"
				tip="Unity を起動しておらず、パソコンの負荷が低いときに、前回の照合から6時間以上経過したプロジェクトを1件ずつ照合します。アバターとワールドの画像も1件ずつ作成します。"
				@update:model-value="save({ autoScan: $event })"
			/>
		</div>
	</div>
	<StorageSettings />
</template>
