import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

const SECTIONS = { guide: "使用方法", seller: "販売者向け", spec: "技術仕様", reference: "資料" }

function field(source: string, name: string): string {
	return (
		source
			.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]
			?.match(new RegExp(`^${name}:\\s*(.+)$`, "m"))?.[1]
			?.trim() ?? ""
	)
}

function pages(root: string, dir: string) {
	return readdirSync(join(root, dir))
		.filter((name) => name.endsWith(".md"))
		.map((name) => {
			const source = readFileSync(join(root, dir, name), "utf8")
			return {
				text: field(source, "title") || name,
				link: `/${dir}/${name.replace(/(index)?\.md$/, "")}`,
				group: field(source, "group"),
				order: Number(field(source, "order") || 99),
			}
		})
		.sort((a, b) => a.order - b.order || a.text.localeCompare(b.text, "ja"))
}

export function sidebar(root: string) {
	return Object.fromEntries(
		Object.entries(SECTIONS).map(([dir, title]) => {
			const groups = new Map<string, { text: string; link: string }[]>()
			for (const { text, link, group } of pages(root, dir))
				groups.set(group || title, [...(groups.get(group || title) ?? []), { text, link }])
			return [`/${dir}/`, [...groups].map(([text, items]) => ({ text, items }))]
		}),
	)
}
