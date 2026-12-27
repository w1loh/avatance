import type { Board } from "~~/shared/board"
import type { UnityProject } from "~~/shared/types"

const { attempt, toast } = useNotice()

async function findProjects() {
	const { projects } = await api<{ projects: UnityProject[] | null }>("GET", "/unity")
	if (projects && !projects.length)
		toast("Unity が起動していません。導入先のプロジェクトを Unity で開いてから、再度実行してください。", true)
	return projects
}

async function ready() {
	const projects = await findProjects()
	if (projects && !projects.length) return false
	return !(
		projects &&
		projects.length > 1 &&
		!(await useModals().ask(
			"複数のプロジェクトを起動中です。導入先の指定は不可能なため、意図と異なるプロジェクトに届く場合があります。「Import」を押す前に Unity の画面でプロジェクト名を確認してください。",
			"送信",
			false,
			projects,
		))
	)
}

const SENT = "Unity に送信しました。Unity の画面で内容を確認してください。"

async function send(post: () => Promise<unknown>) {
	const result = await attempt(async () => {
		if (!(await ready())) return false
		await post()
		toast(SENT)
		return true
	})
	return result.value === true
}

const installUnity = (hash: string, path: string, source?: string) =>
	send(() => api("POST", `/files/${hash}/unity${source === undefined ? "" : "/asset"}`, { path, source }))

const sendBundle = (items: { hash: string; path: string }[], name: string) =>
	send(() => api("POST", "/unity/bundle", { items, name }))

const sendCredits = (projectId: string, board: Board) =>
	send(() => api("POST", `/projects/${projectId}/credits/unity`, board))

const placeUnity = (hash: string, path: string, folder: string) =>
	attempt(async () => {
		const { ask, choose } = useModals()
		const projects = await findProjects()
		if (projects && !projects.length) return
		const known = projects?.filter((p) => p.path) ?? []
		if (!known.length)
			return toast("起動中のプロジェクトの場所を取得できませんでした。「書き出し」を使用してください。", true)
		const project =
			known.length > 1 ? await choose("選択したプロジェクトにファイルを配置します。", known) : known[0]
		if (!project) return
		const place = (overwrite: boolean) =>
			api<{ to: string; result: string }>("POST", `/files/${hash}/unity/place`, {
				path,
				folder,
				project: project.path,
				overwrite,
			})
		let done = await place(false)
		if (done.result === "same") return toast(`「${project.name}」に導入済みです（${done.to}）。`)
		if (done.result === "differs") {
			if (
				!(await ask(
					`「${project.name}」の ${done.to} は、内容の異なるファイルです。上書き前のファイルはアプリの保存先の「backups/projects」に複製します。`,
					"上書き",
				))
			)
				return
			done = await place(true)
		}
		toast(`「${project.name}」の ${done.to} に導入しました。Unity の画面を表示すると、読み込みを開始します。`)
	})

export const useUnity = () => ({ installUnity, sendBundle, sendCredits, placeUnity })
