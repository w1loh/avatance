<script setup lang="ts">
const { go } = useNav()
const stage = useModelStage()
const fitting = useFitting(stage)
const { avatars, room, leadId, loadings } = fitting
const lead = computed(() => loadings.get(leadId.value ?? ""))
const problem = computed(() =>
	room.value && !room.value.avatar
		? "このアバターの商品に prefab と FBX を含む unitypackage がありません。"
		: (lead.value?.problem.value ?? ""),
)
const label = computed(() => problem.value || lead.value?.label.value || "読み込んでいます")
const LIMITS =
	"衣装は FBX の位置と大きさのまま重ねます。prefab での移動や拡大縮小、Modular Avatar の設定、揺れもの、シェーダーの効果は反映しません。体型を変更したアバターとは合わない場合があります。"
</script>

<template>
	<section class="page fitting">
		<PageBar>
			<header class="page-head">
				<h2>試着室</h2>
				<HelpTip :text="LIMITS" />
			</header>
		</PageBar>
		<div v-if="!avatars.length" class="empty">
			<p>試着に使用するアバターの商品がありません。アバターの商品の詳細で「アバター名」を設定してください。</p>
			<UButton icon="i-lucide-boxes" class="mt-3" @click="go('all')">商品の一覧を開く</UButton>
		</div>
		<div v-else class="room">
			<FittingRack :fitting="fitting" />
			<ModelStage :stage="stage" name="試着">
				<span v-if="problem" class="loading" role="alert">{{ problem }}</span>
				<template #state>
					<div class="state" :role="problem ? 'alert' : 'status'">
						<UProgress
							v-if="!problem"
							:model-value="lead?.progress.value ?? null"
							size="xs"
							:aria-label="label"
						/>
						<span>{{ label }}</span>
					</div>
				</template>
			</ModelStage>
			<FittingLayers :fitting="fitting" />
		</div>
	</section>
</template>
