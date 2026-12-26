import type { Avatar, Definition } from "~~/shared/types"

type Kind = "categories" | "tags"

function usage(kind: Kind | "avatars", key: string) {
	const { values } = useFilters()
	return useSync().state.value!.products.filter((p) =>
		kind === "categories" ? p.categoryId === key : values(p, kind).includes(key),
	).length
}

async function renameLabel(kind: Kind, item: Definition, value: string) {
	const next = value.trim()
	if (!next) return false
	if (next === item.name) return true
	const done = await useNotice().attempt(
		() => api("PATCH", `/${kind}/${item.id}`, { name: next }),
		"名前を変更しました。",
	)
	const { filters } = useFilters()
	if (done.ok && kind === "tags") filters.tags = filters.tags.map((tag) => (tag === item.name ? next : tag))
	return done.ok
}

async function removeLabel(kind: Kind, label: string, item: Definition) {
	const used = usage(kind, kind === "tags" ? item.name : item.id)
	if (
		used &&
		!(await useModals().ask(`${label}「${item.name}」を削除し、${used}件の商品から割り当てを解除します。`, "削除"))
	)
		return false
	const done = await useNotice().attempt(
		() => api("DELETE", `/${kind}/${item.id}`),
		`${label}「${item.name}」を削除しました。`,
	)
	if (!done.ok) return false
	const { filters, category } = useFilters()
	if (kind === "tags") filters.tags = filters.tags.filter((tag) => tag !== item.name)
	else if (category.value === item.id) category.value = null
	return true
}

async function saveAvatar(old: Avatar | undefined, name: string, aliases: string[]) {
	const done = await useNotice().attempt(
		() => api(old ? "PATCH" : "POST", old ? `/avatars/${old.id}` : "/avatars", { name, aliases }),
		old ? "アバターを変更しました。" : "アバターを追加しました。",
	)
	const { filters } = useFilters()
	if (done.ok && old) filters.avatars = filters.avatars.map((a) => (a === old.name ? name.trim() : a))
	return done.ok
}

async function removeAvatar({ id, name }: Avatar) {
	const used = usage("avatars", name)
	if (
		used &&
		!(await useModals().ask(`「${name}」を辞書から削除し、${used}件の商品から割り当てを解除します。`, "削除"))
	)
		return false
	if (!(await useNotice().attempt(() => api("DELETE", `/avatars/${id}`), `「${name}」を削除しました。`)).ok)
		return false
	const { filters } = useFilters()
	filters.avatars = filters.avatars.filter((a) => a !== name)
	return true
}

export const useLabels = () => ({ renameLabel, removeLabel, saveAvatar, removeAvatar })
