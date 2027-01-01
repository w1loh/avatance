import type { SyncedParameter } from "../../shared/types"
import { scalar } from "../../shared/unity-clip"
import { REFERENCE } from "../../shared/unity-yaml"

const DEFAULT_BITS = 8
const MAX_BITS = 32
const EXPRESSION = { bool: "2" }
const MODULAR = { none: "0", bool: "3" }

export interface Known {
	bool: boolean
	value: number
}

export interface Declaration {
	known: [name: string, Known][]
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

const GENERATED = /class: VRCFury|ns: VF\.|asm: VRCFury/

const defaultOf = (record: Map<string, string>) => Number(record.get("defaultValue")) || 0

export const knownExpressions = (text: string): [string, Known][] =>
	records(text).map((record) => [
		record.get("name") ?? "",
		{ bool: record.get("valueType") === EXPRESSION.bool, value: defaultOf(record) },
	])

const knownModular = (body: string): [string, Known][] =>
	records(body).flatMap((record) => {
		const type = record.get("syncType") ?? MODULAR.none
		if (type === MODULAR.none || record.get("isPrefix") === "1") return []
		const known = { bool: type === MODULAR.bool, value: defaultOf(record) }
		return [record.get("nameOrPrefix"), record.get("remapTo")].flatMap((name): [string, Known][] =>
			name ? [[name, known]] : [],
		)
	})

export function declarationOf(body: string): Omit<Declaration, "parents"> | null {
	const isModular = /^ {2}- nameOrPrefix: /m.test(body)
	const dynamic = GENERATED.test(body)
	if (!isModular && !dynamic) return null
	const known = isModular ? knownModular(body) : []
	return { synced: isModular ? readModularParameters(body) : [], known, dynamic }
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
