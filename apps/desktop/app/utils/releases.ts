import { packageLabel, type ReleaseFile } from "~~/shared/types"
import type { ProductDetail } from "~/types"

export const releaseTitle = (release: { label: string; version: string }) => release.label || release.version

export const isStoreOnly = (files: { kind: "unity" | "archive"; inspection: { error: string | null } }[]) =>
	!!files.length && files.every((f) => f.kind === "archive" && !f.inspection.error)

export interface InstallableRelease {
	id: string
	label: string
	files: ReleaseFile[]
	target: { releaseId: string } | { packageId: string; version: string }
}

export interface UnitySource {
	value: string
	label: string
	hash: string
	entry: string
}

export function installableReleases({ index, packages }: ProductDetail): InstallableRelease[] {
	const indexed =
		index?.releases
			.filter((r) => !r.blocked && r.contents.some((f) => f.kind === "unity"))
			.map((r) => ({
				id: r.version,
				label: r.version,
				files: r.contents,
				target: { packageId: index.packageId, version: r.version },
			})) ?? []
	return [
		...indexed,
		...packages
			.filter((pkg) => !pkg.migratedTo)
			.flatMap((pkg) =>
				pkg.releases
					.filter(
						(r) =>
							r.state === "finalized" &&
							!r.deletedAt &&
							r.files.some((f) => f.kind === "unity" && f.inspection.unityPackages.length),
					)
					.map((r) => ({
						id: r.id,
						label: [packageLabel(pkg.name), releaseTitle(r)].filter(Boolean).join(" / "),
						files: r.files,
						target: { releaseId: r.id },
					})),
			),
	]
}

export const unitySources = (files: ReleaseFile[]): UnitySource[] =>
	files
		.filter((f) => f.kind === "unity")
		.flatMap((f) =>
			f.inspection.unityPackages
				.filter((p) => !f.entries || f.entries.includes(p.path))
				.map((p) => ({
					value: `${f.hash}/${p.path}`,
					label: (p.path || f.name).split("/").pop()!,
					hash: f.hash,
					entry: p.path,
				})),
		)
