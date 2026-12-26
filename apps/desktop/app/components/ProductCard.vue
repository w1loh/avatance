<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

defineProps<{ product: ProductSummary; on: boolean; marked: boolean; lead: boolean; index?: string }>()
defineEmits<{ open: []; mark: []; drag: [event: DragEvent] }>()
</script>

<template>
	<li :class="{ on, lead }" draggable="true" @dragstart="$emit('drag', $event)">
		<RowCheck :checked="marked" :label="`${product.name} を選択`" @change="$emit('mark')" />
		<button type="button" @click="$emit('open')">
			<ProductThumb :product="product" />
			<span class="name"><CategoryIcon :id="product.categoryId" />{{ product.name }}</span>
			<small v-if="product.shop">{{ product.shop }}</small>
			<ProductStates :product="product" :index="index" :lead="lead" label />
		</button>
	</li>
</template>
