export const DRAG_TYPE = "application/x-avatance"

export function writeDraggedIds(event: DragEvent, ids: string[]) {
	event.dataTransfer?.setData(DRAG_TYPE, JSON.stringify(ids))
}

export function readDraggedIds(event: DragEvent): string[] | null {
	const raw = event.dataTransfer?.getData(DRAG_TYPE)
	if (!raw) return null
	try {
		const ids: unknown = JSON.parse(raw)
		return Array.isArray(ids) && ids.every((id) => typeof id === "string") ? ids : null
	} catch {
		return null
	}
}
