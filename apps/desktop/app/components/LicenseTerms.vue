<script setup lang="ts">
import { type License, type LicenseLevel, VN3_GROUPS } from "@avatance/shared"

defineProps<{ license: License }>()
const ICONS: Record<LicenseLevel, string> = {
	allow: "i-lucide-circle-check",
	limited: "i-lucide-circle-alert",
	ask: "i-lucide-circle-help",
	deny: "i-lucide-circle-x",
}
</script>

<template>
	<div class="license-terms">
		<p v-if="license.special" class="special"><strong>特記事項</strong>{{ license.special }}</p>
		<div v-for="group in VN3_GROUPS" :key="group.label">
			<h4>{{ group.label }}</h4>
			<dl>
				<template v-for="[letter, label] in group.items" :key="letter">
					<dt>{{ label }}</dt>
					<dd v-if="license.terms[letter]" :class="license.terms[letter].level">
						<UIcon :name="ICONS[license.terms[letter].level]" />{{ license.terms[letter].text }}
					</dd>
					<dd v-else class="none">記載なし</dd>
				</template>
			</dl>
		</div>
	</div>
</template>
