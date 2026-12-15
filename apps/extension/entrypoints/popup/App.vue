<script setup lang="ts">
import { onMounted, ref } from "vue"
import { ask, type Status } from "../../lib/messages"
import { paletteVariables } from "../../lib/palette"

const palette = paletteVariables()

const status = ref<Status | null>(null)
const code = ref("")
const error = ref("")
const pairing = ref(false)
const busy = ref(false)

async function load() {
	try {
		status.value = await ask({ type: "status" })
		pairing.value = !status.value.paired
	} catch (e) {
		error.value = (e as Error).message
	}
}
async function pair() {
	busy.value = true
	error.value = ""
	try {
		status.value = await ask({ type: "pair", code: code.value })
		pairing.value = false
		code.value = ""
	} catch (e) {
		error.value = (e as Error).message
	}
	busy.value = false
}
onMounted(load)
</script>

<template>
	<main :style="palette">
		<h1><img src="/icon-48.png" alt="" width="24" height="24" />Avatance Connector</h1>
		<template v-if="status">
			<p v-if="status.paired" :class="status.connected ? 'ok' : 'warn'">
				{{ status.connected ? "Avatance に接続中" : status.message }}
			</p>
			<p v-if="status.connected && status.message" class="warn">{{ status.message }}</p>
			<p v-if="status.pending">
				未送信のダウンロードが {{ status.pending }} 件あります。Avatance の起動中は1分ごとに自動で送信します。
			</p>
			<form v-if="pairing" @submit.prevent="pair">
				<label
					>Avatance の「設定」に表示したコード<input
						v-model="code"
						inputmode="numeric"
						pattern="\d{6}"
						maxlength="6"
						required
						autofocus
						placeholder="000000"
				/></label>
				<button :disabled="busy">接続</button>
				<p v-if="error" class="error" role="alert">{{ error }}</p>
			</form>
			<button v-else class="plain" @click="pairing = true">再接続</button>
		</template>
		<p v-else-if="error" class="error" role="alert">{{ error }}</p>
	</main>
</template>

<style>
:root {
	color-scheme: light dark;
}
body {
	margin: 0;
	width: 280px;
	font:
		14px/1.6 "Yu Gothic UI",
		"Meiryo",
		system-ui,
		sans-serif;
}
main {
	padding: 16px;
	display: grid;
	gap: 12px;
}
h1,
p {
	margin: 0;
}
h1 {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 15px;
}
form,
label {
	display: grid;
	gap: 6px;
}
label {
	font-size: 12px;
}
input {
	font: 22px/1.4 system-ui;
	letter-spacing: 0.2em;
	padding: 4px 8px;
}
button {
	font: inherit;
	padding: 6px 12px;
	border: 0;
	border-radius: 6px;
	background: var(--accent);
	color: var(--accent-text);
	cursor: pointer;
	&:disabled {
		opacity: 0.5;
	}
	&.plain {
		background: none;
		color: inherit;
		border: 1px solid var(--border);
		justify-self: start;
	}
}
.ok {
	color: var(--ok);
}
.warn {
	color: var(--warn);
}
.error {
	color: var(--error);
}
</style>
