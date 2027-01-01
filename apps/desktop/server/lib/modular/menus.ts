import type { SyncedParameter } from "../../../shared/types"
import type { Known } from "../parameters"
import type { Component } from "./components"
import { flagAt, numberAt, textAt } from "./fields"

const BUTTON = 101
const TOGGLE = 102
const WIDE = 8
const SAME = 0.005

export interface MenuItem {
	component: Component
	parameter: string
	own: boolean
}

const PARAMETER = "Control.parameter.name"

export function menuItemOf(component: Component, reacts: boolean): MenuItem | null {
	const { fields, id } = component
	const type = numberAt(fields, "Control.type")
	const name = textAt(fields, PARAMETER).trim()
	if (name) return { component, parameter: name, own: false }
	return reacts && (type === BUTTON || type === TOGGLE) ? { component, parameter: `menu:${id}`, own: true } : null
}

export function isChosen({ component: { fields }, parameter }: MenuItem, known: Map<string, Known>): boolean {
	const found = known.get(parameter)
	if (flagAt(fields, "automaticValue")) return found?.bool ? found.value !== 0 : flagAt(fields, "isDefault")
	if (found) return Math.abs(found.value - numberAt(fields, "Control.value")) < SAME
	return flagAt(fields, "isDefault")
}

function valuesOf(items: MenuItem[]): number[] {
	const list = items.map(({ component: { fields } }) => ({
		auto: flagAt(fields, "automaticValue"),
		first: flagAt(fields, "isDefault"),
		value: numberAt(fields, "Control.value"),
	}))
	const used = new Set(list.filter((item) => !item.auto).map((item) => Math.trunc(item.value)))
	const next = () => {
		let value = 1
		while (used.has(value)) value++
		used.add(value)
		return value
	}
	const manual = list.find((item) => item.first && !item.auto)?.value
	const alone = list.length === 1 && list[0]!.first && list[0]!.auto
	const start = alone ? 1 : (manual ?? (used.has(0) ? next() : 0))
	used.add(start)
	return list.map(({ auto, first, value }) => {
		if (!auto) return value
		return first ? start : next()
	})
}

const isWide = (value: number) => value < 0 || value > 1 || Math.abs(value - Math.round(value)) > 0.01

export function menuParameters(items: MenuItem[], known: Map<string, Known>): SyncedParameter[] {
	const groups = new Map<string, MenuItem[]>()
	for (const item of items) {
		if (known.has(item.parameter)) continue
		const group = groups.get(item.parameter) ?? []
		if (!group.length) groups.set(item.parameter, group)
		group.push(item)
	}
	return [...groups].flatMap(([name, group]) => {
		if (!group.some(({ component }) => flagAt(component.fields, "isSynced"))) return []
		return [{ name, own: group[0]!.own, bits: valuesOf(group).some(isWide) ? WIDE : 1 }]
	})
}
