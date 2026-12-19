<script setup lang="ts">
import { type HostingAccount, type HostingState, workersUrl } from "~~/shared/types"

const props = defineProps<{ hosting: HostingState | null; available: boolean; prefix: string | undefined }>()
const { attempt, tryRead } = useNotice()
const { act, confirmUrl, publish } = useSeller()
const { ask } = useModals()
const accounts = ref<HostingAccount[]>([])
const options = computed(() => accounts.value.map((a) => ({ label: a.name, value: a.id })))
const form = reactive({ accountId: "", subdomain: "", worker: "" })
const account = computed(() => accounts.value.find((a) => a.id === form.accountId))
const subdomain = computed(() => account.value?.subdomain ?? form.subdomain)
const editing = ref(false)
const choosing = computed(() => !!props.hosting && (!props.hosting.url || editing.value))

const suggestion = () =>
	`${
		props.prefix
			?.split(".")
			.at(-1)
			?.replace(/[^a-z0-9-]/g, "") || "shop"
	}-avatance`

watch(
	choosing,
	async (open) => {
		if (!open || accounts.value.length) return
		const found = await tryRead(() => api<HostingAccount[]>("GET", "/seller/hosting/accounts"))
		if (!found.ok) return
		accounts.value = found.value
		form.accountId = props.hosting?.accountId ?? found.value[0]?.id ?? ""
		form.worker = props.hosting?.worker ?? suggestion()
	},
	{ immediate: true },
)

const connect = () =>
	attempt(
		() => api("POST", "/seller/hosting/connect"),
		"ブラウザで Cloudflare にログインし、Avatance を許可してください。",
	)

async function configure() {
	const { ok, replace } = await confirmUrl(workersUrl(form.worker, subdomain.value))
	if (!ok) return
	const result = await act(
		() => api<{ url: string }>("POST", "/seller/hosting", { ...form, replaceUrl: replace }),
		"公開先を設定しました。",
	)
	if (result.ok) editing.value = false
}

async function disconnect() {
	if (!(await ask("Cloudflare との連携を解除します。公開済みのファイルは Cloudflare に残ります。", "解除", false)))
		return
	await act(() => api("DELETE", "/seller/hosting"), "連携を解除しました。")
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
			<p v-if="!available" class="note">このバージョンでは Cloudflare との連携を使用できません。</p>
			<UButton v-else-if="!hosting" icon="i-lucide-cloud-upload" @click="connect">Cloudflare と連携</UButton>
			<template v-else-if="choosing">
				<div class="columns">
					<FieldRow label="アカウント"><SelectField v-model="form.accountId" :items="options" /></FieldRow>
					<FieldRow v-if="account && !account.subdomain" label="サブドメイン"
						><UInput v-model="form.subdomain" required maxlength="63" placeholder="shop"
					/></FieldRow>
					<FieldRow label="Worker の名前" tip="公開用の Worker の名前です。URL の先頭に使用します。"
						><UInput v-model="form.worker" required maxlength="63"
					/></FieldRow>
				</div>
				<p v-if="account" class="note">公開 URL: {{ workersUrl(form.worker || "…", subdomain || "…") }}</p>
				<p class="note">{{ SUBDOMAIN_TIP }}</p>
				<div class="actions">
					<UButton icon="i-lucide-save" :disabled="!account" @click="configure">公開先を設定</UButton>
					<UButton v-if="hosting.url" variant="ghost" @click="editing = false">キャンセル</UButton>
					<UButton variant="ghost" color="error" @click="disconnect">連携を解除</UButton>
				</div>
			</template>
			<template v-else>
				<p>{{ hosting.accountName }} の <code>{{ hosting.url }}</code> に公開しています。</p>
				<p v-if="!hosting.active" class="note">
					ショップ情報の公開 URL が異なるため、自動公開を停止しています。公開先を設定し直してください。
				</p>
				<div class="actions">
					<UButton v-if="hosting.active" icon="i-lucide-cloud-upload" @click="publish">今すぐ公開</UButton>
					<UButton icon="i-lucide-settings" @click="editing = true">公開先を変更</UButton>
					<UButton variant="ghost" color="error" @click="disconnect">連携を解除</UButton>
				</div>
			</template>
		</div>
	</div>
</template>
