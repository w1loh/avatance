<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

defineProps<{ product: ProductSummary; on: boolean; marked: boolean; blur: boolean; index?: string }>()
defineEmits<{ open: []; mark: []; drag: [event: DragEvent] }>()
</script>

<template>
	<li :class="{ on }" draggable="true" @dragstart="$emit('drag', $event)">
		<RowCheck :checked="marked" :label="`${product.name} を選択`" @change="$emit('mark')" />
		<button type="button" @click="$emit('open')">
			<span class="thumb" :class="{ blur }"
				><img
					v-if="product.thumbnail"
					:src="`/api/thumbnails/${product.thumbnail}`"
					alt=""
					loading="lazy" /><UIcon v-else :name="categoryIcon(product.categoryId)"
			/></span>
			<span class="name"><CategoryIcon :id="product.categoryId" />{{ product.name }}</span>
			<small v-if="product.shop">{{ product.shop }}</small>
			<ProductStates :product="product" :index="index" label />
		</button>
	</li>
</template>
