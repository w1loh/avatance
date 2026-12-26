<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

defineProps<{ product: ProductSummary; on: boolean; marked: boolean; lead?: boolean; note?: string }>()
defineEmits<{ open: []; mark: []; drag: [event: DragEvent] }>()
</script>

<template>
	<tr :class="{ on, lead }" draggable="true" @dragstart="$emit('drag', $event)" @click="$emit('open')">
		<td @click.stop><RowCheck :checked="marked" :label="`${product.name} を選択`" @change="$emit('mark')" /></td>
		<td>
			<ProductCell :product="product" :name="product.name" :note="note ?? product.shop"
				><button type="button" class="row-name">{{ product.name }}</button></ProductCell
			>
		</td>
		<slot />
	</tr>
</template>
