import { isAvatanceName } from "@avatance/shared"

export async function droppedFiles(transfer: DataTransfer): Promise<{ files: File[]; folder: boolean }> {
	const entries = [...transfer.items].flatMap((item) => item.webkitGetAsEntry() ?? [])
	const files: File[] = []
	const read = async (entry: FileSystemEntry, inside: boolean): Promise<void> => {
		if (entry.isFile) {
			if (!inside || /\.(zip|unitypackage)$/i.test(entry.name) || isAvatanceName(entry.name)) {
				files.push(
					await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)),
				)
			}
			return
		}
		const reader = (entry as FileSystemDirectoryEntry).createReader()
		for (;;) {
			const children = await new Promise<FileSystemEntry[]>((resolve, reject) =>
				reader.readEntries(resolve, reject),
			)
			if (!children.length) return
			for (const child of children) await read(child, true)
		}
	}
	const folder = entries.some((e) => e.isDirectory)
	for (const entry of entries) await read(entry, false)
	return { files, folder }
}

export function saveFile(name: string, data: BlobPart) {
	const link = document.createElement("a")
	link.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }))
	link.download = name
	link.click()
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
