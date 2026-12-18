<script setup lang="ts">
import type { HostingAccount, SellerData } from "~~/shared/types"

const props = defineProps<{ data: SellerData }>()
const { attempt, toast, tryRead } = useNotice()
const { act } = useSeller()
const { ask } = useModals()
const accounts = ref<HostingAccount[]>([])
const form = reactive({ accountId: "", subdomain: "", worker: "" })
const hosting = computed(() => props.data.hosting)
const account = computed(() => accounts.value.find((a) => a.id === form.accountId))
const active = computed(() => !!hosting.value?.url && hosting.value.url === props.data.profile?.url)
const editing = ref(false)
const choosing = computed(() => !!hosting.value && (!hosting.value.url || editing.value))

const suggestion = () => {
	const last = props.data.profile?.prefix.split(".").at(-1) ?? "shop"
	return `${last.replace(/[^a-z0-9-]/g, "") || "shop"}-avatance`
}

watch(
	choosing,
	async (open) => {
		if (!open || accounts.value.length) return
		const found = await tryRead(() => api<HostingAccount[]>("GET", "/seller/hosting/accounts"))
		if (!found.ok) return
		accounts.value = found.value
		form.accountId = hosting.value?.accountId ?? found.value[0]?.id ?? ""
		form.worker = hosting.value?.worker ?? suggestion()
	},
	{ immediate: true },
)

const connect = () =>
	attempt(
		() => api("POST", "/seller/hosting/connect"),
		"ブラウザで Cloudflare にログインし、Avatance を許可してください。",
	)

async function configure() {
	const open = props.data.items.flatMap((i) => i.variants).filter((v) => v.exportedAt && !v.customUrl).length
	const next = `https://${form.worker}.${account.value?.subdomain ?? form.subdomain}.workers.dev/`
	const replaceUrl = !!open && !!props.data.profile?.url && props.data.profile.url !== next
	if (
		replaceUrl &&
		!(await ask(
			`公開済みの${open}件のバリエーションで、公開 URL を変更します。書き出し後に以前の公開先への移転情報の配置と、BOOTH の .avatance の差し替えが必要です。`,
			"変更",
			false,
		))
	)
		return
	const result = await act(
		() => api<{ url: string }>("POST", "/seller/hosting", { ...form, replaceUrl }),
		"公開先を設定しました。",
	)
	if (result.ok) editing.value = false
}

async function disconnect() {
	if (!(await ask("Cloudflare との連携を解除します。公開済みのファイルは Cloudflare に残ります。", "解除", false)))
		return
	await act(() => api("DELETE", "/seller/hosting"), "連携を解除しました。")
}

async function deploy() {
	const result = await act(() => api("POST", "/seller/hosting/deploy"))
	if (result.ok) toast("Cloudflare に公開しました。")
}
</script>

<template>
	<div class="pref">
		<h3>自動公開<HelpTip :text="HOSTING_TIP" /></h3>
		<div>
			<p class="note">
				公開先はどのサービスでも使用できます。GitHub Pages、ロリポップ！デプロイナウ、Netlify
				などに出力先フォルダの内容を置いてください。Cloudflare と連携した場合だけ、書き出しと同時に Avatance
				が自動で公開します。
			</p>
			<template v-if="!data.hostingAvailable">
				<p class="note">このバージョンでは Cloudflare との連携を使用できません。</p>
			</template>
			<template v-else-if="!hosting">
				<UButton icon="i-lucide-cloud-upload" @click="connect">Cloudflare と連携</UButton>
			</template>
			<template v-else-if="choosing">
				<div class="columns">
					<FieldRow label="アカウント"
						><SelectField
							v-model="form.accountId"
							:items="accounts.map((a) => ({ label: a.name, value: a.id }))"
					/></FieldRow>
					<FieldRow v-if="account && !account.subdomain" label="サブドメイン" :tip="SUBDOMAIN_TIP"
						><UInput v-model="form.subdomain" required maxlength="63" placeholder="shop"
					/></FieldRow>
					<FieldRow label="Worker の名前" tip="公開用の Worker の名前です。URL の先頭に使用します。"
						><UInput v-model="form.worker" required maxlength="63"
					/></FieldRow>
				</div>
				<p v-if="account" class="note">
					公開 URL: https://{{ form.worker || "…" }}.{{
						account.subdomain ?? (form.subdomain || "…")
					}}.workers.dev/
				</p>
				<p class="note">{{ SUBDOMAIN_TIP }}</p>
				<div class="actions">
					<UButton icon="i-lucide-save" :disabled="!account" @click="configure">公開先を設定</UButton>
					<UButton v-if="hosting.url" variant="ghost" @click="editing = false">キャンセル</UButton>
					<UButton variant="ghost" color="error" @click="disconnect">連携を解除</UButton>
				</div>
			</template>
			<template v-else>
				<p>{{ hosting.accountName }} の <code>{{ hosting.url }}</code> に公開しています。</p>
				<p v-if="!active" class="note">
					ショップ情報の公開 URL が異なるため、自動公開を停止しています。公開先を設定し直してください。
				</p>
				<div class="actions">
					<UButton v-if="active" icon="i-lucide-cloud-upload" @click="deploy">今すぐ公開</UButton>
					<UButton icon="i-lucide-settings" @click="editing = true">公開先を変更</UButton>
					<UButton variant="ghost" color="error" @click="disconnect">連携を解除</UButton>
				</div>
			</template>
		</div>
	</div>
</template>
