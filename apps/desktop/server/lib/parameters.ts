import type { SyncedParameter } from "../../shared/types"
import { scalar } from "../../shared/unity-clip"
import { REFERENCE } from "../../shared/unity-yaml"

const DEFAULT_BITS = 8
const MAX_BITS = 32
const EXPRESSION = { bool: "2" }
const MODULAR = { none: "0", bool: "3" }

export interface Declaration {
	parents: bigint[]
	synced: SyncedParameter[]
	dynamic: boolean
}

function records(body: string): Map<string, string>[] {
	const found = body.match(/^ {2}parameters:\r?\n((?: {2}[- ] .*(?:\r?\n|$))*)/m)?.[1] ?? ""
	return found
		.split(/^ {2}- /m)
		.slice(1)
		.map(
			(text) =>
				new Map(
					text
						.split(/\r?\n/)
						.map((line) => line.trim())
						.flatMap((line) => {
							const at = line.indexOf(":")
							return at < 0 ? [] : [[line.slice(0, at), scalar(line.slice(at + 1))] as const]
						}),
				),
		)
}

function bitsOf(record: Map<string, string>, isBool: boolean): number {
	if (isBool) return 1
	const bits = Number(record.get("bitWidth")) || DEFAULT_BITS
	return Math.min(Math.max(bits, 1), MAX_BITS)
}

export const isParameterList = (text: string) => /^ {4}valueType: /m.test(text)

export const readExpressionParameters = (text: string): SyncedParameter[] =>
	records(text).flatMap((record) => {
		const name = record.get("name")
		if (!name || record.get("networkSynced") === "0") return []
		return [{ name, own: false, bits: bitsOf(record, record.get("valueType") === EXPRESSION.bool) }]
	})

const readModularParameters = (body: string): SyncedParameter[] =>
	records(body).flatMap((record) => {
		const name = record.get("remapTo") || record.get("nameOrPrefix")
		const type = record.get("syncType") ?? MODULAR.none
		if (!name || type === MODULAR.none || record.get("localOnly") === "1" || record.get("isPrefix") === "1")
			return []
		return [{ name, own: record.get("internalParameter") === "1", bits: bitsOf(record, type === MODULAR.bool) }]
	})

const MENU_ITEM = /^ {2}automaticValue: /m
const UNSYNCED_ITEM = /^ {2}isSynced: 0|^ {4}type: 103\b/m
const GENERATED = /class: VRCFury|ns: VF\.|asm: VRCFury/

export function declarationOf(body: string): Omit<Declaration, "parents"> | null {
	const synced = /^ {2}- nameOrPrefix: /m.test(body) ? readModularParameters(body) : []
	const dynamic = MENU_ITEM.test(body) ? !UNSYNCED_ITEM.test(body) : GENERATED.test(body)
	return synced.length || dynamic ? { synced, dynamic } : null
}

const ASSIGNED = new RegExp(String.raw`^ {2}expressionParameters: ${REFERENCE}`, "m")
const REASSIGNED = new RegExp(
	String.raw`^ *propertyPath: expressionParameters\r?\n +value:.*\r?\n +objectReference: ${REFERENCE}`,
	"m",
)
export const assignedList = (body: string) => body.match(ASSIGNED)?.[2]
export const reassignedList = (body: string) => body.match(REASSIGNED)?.[2]

export function mergeParameters(lists: SyncedParameter[]): SyncedParameter[] {
	const merged = new Map<string, SyncedParameter>()
	for (const parameter of lists) {
		const known = merged.get(parameter.name)
		if (!known || known.bits < parameter.bits) merged.set(parameter.name, parameter)
	}
	return [...merged.values()]
}
