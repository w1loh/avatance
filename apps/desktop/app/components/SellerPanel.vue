<script setup lang="ts">
import type { SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { avatarNames } = useSync()
const { data, variantId, act } = useSeller()
const item = computed(() => data.value!.items.find((i) => i.id === props.variant.itemId)!)
const drafts = computed(() => props.variant.versions.filter((v) => v.state === "draft"))
const released = computed(() => props.variant.versions.filter((v) => v.state !== "draft"))
const setAvatars = (avatars: string[]) => act(() => api("PATCH", `/seller/variants/${props.variant.id}`, { avatars }))
</script>

<template>
	<aside class="panel wide">
		<header class="named-head">
			<div><small>{{ item.name }}</small><strong>{{ variant.name }}</strong></div>
			<UButton
				icon="i-lucide-x"
				variant="ghost"
				class="text-muted"
				aria-label="閉じる"
				@click="variantId = null"
			/>
		</header>
		<div class="panel-body">
			<section>
				<FieldRow label="対応アバター" :tip="SELLER_VARIANT_AVATAR_TIP"
					><TagInput
						:model-value="variant.avatars"
						label="対応アバター"
						:suggestions="avatarNames"
						@update:model-value="setAvatars"
				/></FieldRow>
			</section>

			<SellerDraft v-for="draft in drafts" :key="draft.id" :variant="variant" :draft="draft" />
			<section v-if="!drafts.length">
				<h3>新しいバージョン</h3>
				<SellerAdd :variant="variant" />
			</section>

			<SellerExportSection :variant="variant" />
			<SellerPublishSection :variant="variant" />
			<SellerReleasedList v-if="released.length" :versions="released" />
			<SellerVariantSettings :variant="variant" :item="item" />
		</div>
	</aside>
</template>
