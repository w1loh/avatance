import type { ProjectKind } from "~~/shared/types"

const KINDS = {
	avatar: { icon: "i-lucide-person-height", label: "アバター" },
	world: { icon: "i-lucide-earth", label: "ワールド" },
	none: { icon: "i-lucide-square-dashed", label: "VRChat SDK なし" },
}

export const projectKind = (kind: ProjectKind) => KINDS[kind ?? "none"]
export const projectIcon = (kind: ProjectKind) => projectKind(kind).icon
