import { openUrl } from "./windows"

const PATIENCE = 45_000

let expected: number | null = null

export function openPage(url: string): void {
	openUrl(url)
	const host = URL.parse(url)?.hostname ?? ""
	if ((host === "booth.pm" || host.endsWith(".booth.pm")) && useApp().lib.access.extension()) expected ??= Date.now()
}

export function heardExtension(): void {
	expected = null
}

export function takeSilence(): boolean {
	if (expected === null || Date.now() - expected < PATIENCE) return false
	expected = null
	return true
}
