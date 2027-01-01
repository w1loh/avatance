import type { CreditExtra, CreditProduct, Credits, ProjectDetail, ProjectItem } from "../../../shared/types"
import type { Library } from "../library"
import { type ReleaseLicense, releaseLicenses } from "../library/licenses"
import { highest } from "../library/rules"

const usedBy = (items: ProjectItem[]) => (row: ReleaseLicense) =>
	items.some((item) =>
		row.releaseId
			? item.releaseIds.includes(row.releaseId)
			: row.source === item.packageId &&
				(item.releaseIds.includes(row.version) || item.versions.includes(row.version)),
	)

export function credits(lib: Library, detail: ProjectDetail, used: ProjectItem[], extras: CreditExtra[]): Credits {
	const groups = new Map<string, ProjectItem[]>()
	for (const item of used) groups.set(item.productId, [...(groups.get(item.productId) ?? []), item])
	const licenses = releaseLicenses(lib, [...groups.keys()]).filter((row) => row.license)
	const products = [...groups].map(([productId, items]): CreditProduct => {
		const product = lib.products.get(productId)
		const own = licenses.filter((row) => row.productId === productId)
		const term = (own.find(usedBy(items)) ?? highest(own))?.license?.terms.V
		return {
			productId,
			name: product.name,
			shop: product.shop,
			url: product.url,
			versions: [...new Set(items.flatMap((item) => item.versions))],
			credit: term ? (term.level === "allow" ? "free" : "required") : "unknown",
			condition: term?.text ?? "",
		}
	})
	return {
		project: detail.project.name,
		products,
		packages: detail.packages.map(({ name, displayName, version, author, url }) => ({
			name,
			displayName,
			version,
			author: author ?? "",
			url: url ?? "",
		})),
		extras,
	}
}
