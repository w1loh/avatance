import type { PanelTab, SettingsTab, View } from "~/types"

const view = ref<View>("all")
const folderId = ref<string | null>(null)
const selected = ref<string | null>(null)
const projectId = ref<string | null>(null)
const setId = ref<string | null>(null)
const projectVisit = ref(0)
const settingsTab = ref<SettingsTab>("general")
const panelTab = ref<PanelTab>("detail")

function go(next: View, folder: string | null = null) {
	view.value = next
	folderId.value = folder
	selected.value = null
	projectId.value = null
}

function openSet(id: string) {
	go("set")
	setId.value = id
}

function openProject(id: string) {
	view.value = "projects"
	projectId.value = id
	projectVisit.value++
}

export function scrollMainToTop() {
	const main = document.querySelector("main")
	if (main) main.scrollTop = 0
}

export const useNav = () => ({
	view,
	folderId,
	selected,
	projectId,
	projectVisit,
	setId,
	settingsTab,
	panelTab,
	go,
	openProject,
	openSet,
})
