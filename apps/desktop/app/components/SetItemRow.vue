<script setup lang="ts">
import type { SetItem } from "~~/shared/types"
import type { ProductDetail } from "~/types"
import type { InstallableRelease } from "~/utils/releases"

const props = defineProps<{ setId: string; item: SetItem }>()
const { product } = useSync()
const { selected } = useNav()
const { attempt } = useNotice()
const releases = shallowRef<InstallableRelease[] | null>(null)
const summary = computed(() => product(props.item.productId))
const options = computed(() => [
	{ label: "最新を使う", value: null as string | null },
	...(releases.value ?? []).map((r) => ({ label: r.label, value: r.id as string | null })),
])
const lost = computed(
	() => !!releases.value && !!props.item.releaseId && !releases.value.some((r) => r.id === props.item.releaseId),
)
const path = computed(() => `/sets/${props.setId}/items/${props.item.productId}`)

onMounted(async () => {
	const detail = await api<ProductDetail>("GET", `/products/${props.item.productId}`).catch(() => null)
	releases.value = detail ? installableReleases(detail) : []
})
const pin = (releaseId: string | null) => attempt(() => api("PATCH", path.value, { releaseId }))
const remove = () => attempt(() => api("DELETE", path.value))
</script>

<template>
	<tr :class="{ on: selected === item.productId }" @click="selected = item.productId">
		<td>
			<button type="button" class="row-name">{{ summary?.name }}</button>
			<p class="note">{{ summary?.shop }}</p>
		</td>
		<td @click.stop>
			<SelectField
				:model-value="item.releaseId"
				:items="options"
				:loading="!releases"
				class="w-full"
				:aria-label="`${summary?.name} のバージョン`"
				@update:model-value="pin"
			/>
			<p v-if="lost" class="problem">固定したバージョンが見つかりません。導入時は最新を使います。</p>
			<p v-else-if="item.entries.length" class="note">{{ item.entries.join("、") }}</p>
		</td>
		<td>
			<UTooltip text="セットから外す"
				><UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${summary?.name} をセットから外す`"
					@click.stop="remove"
			/></UTooltip>
		</td>
	</tr>
</template>
