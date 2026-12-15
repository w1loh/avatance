import type { UnityProject } from "~~/shared/types"

const stack = shallowRef<symbol[]>([])

export const isComposing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229

export interface Question {
	text: string
	action: string
	danger: boolean
	projects?: UnityProject[]
	choose?: boolean
	list?: string[]
}
const question = ref<Question | null>(null)
let resolveQuestion: ((answer: boolean | UnityProject) => void) | null = null

export const useModals = () => ({
	stack,
	question,
	push(id: symbol) {
		stack.value = [...stack.value, id]
	},
	pop(id: symbol) {
		stack.value = stack.value.filter((s) => s !== id)
	},
	ask(text: string, action: string, danger = true, projects?: UnityProject[], list?: string[]): Promise<boolean> {
		resolveQuestion?.(false)
		question.value = { text, action, danger, projects, list }
		return new Promise((resolve) => {
			resolveQuestion = (answer) => resolve(!!answer)
		})
	},
	choose(text: string, projects: UnityProject[]): Promise<UnityProject | null> {
		resolveQuestion?.(false)
		question.value = { text, action: "", danger: false, projects, choose: true }
		return new Promise((resolve) => {
			resolveQuestion = (answer) => resolve(typeof answer === "object" ? answer : null)
		})
	},
	answer(value: boolean | UnityProject) {
		question.value = null
		resolveQuestion?.(value)
		resolveQuestion = null
	},
})
