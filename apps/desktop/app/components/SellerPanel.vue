<script setup lang="ts">
import type { SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { data, variantId } = useSeller()
const item = computed(() => data.value!.items.find((i) => i.id === props.variant.itemId)!)
const drafts = computed(() => props.variant.versions.filter((v) => v.state === "draft"))
const released = computed(() => props.variant.versions.filter((v) => v.state !== "draft"))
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
