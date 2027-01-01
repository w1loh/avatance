import type { InstallItem, InstallPlan } from "~~/shared/types"

const SETTLED = new Set<InstallItem["kind"]>(["add", "same", "folder"])

export const needsReview = ({ items, leftover, hasScripts }: InstallPlan) =>
	hasScripts || leftover.length > 0 || !items.some((i) => i.kind === "add") || items.some((i) => !SETTLED.has(i.kind))
