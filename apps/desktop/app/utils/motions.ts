export interface Motion {
	id: string
	label: string
	still?: boolean
}

export const MOTIONS: Motion[] = [
	{ id: "stand", label: "自然に立つ", still: true },
	{ id: "spread", label: "T ポーズ", still: true },
	{ id: "idle", label: "待機" },
	{ id: "wave", label: "手を振る" },
	{ id: "cheer", label: "喜ぶ" },
	{ id: "walk", label: "歩く" },
	{ id: "jog", label: "走る" },
	{ id: "crouch", label: "しゃがんで歩く" },
	{ id: "sit", label: "椅子に座る" },
	{ id: "lie", label: "寝転ぶ" },
]

export function arrange<T extends { id: string }>(motions: T[], order: string[]): T[] {
	const places = new Map(order.map((id, i) => [id, i]))
	const place = ({ id }: T) => places.get(id) ?? order.length
	return motions.toSorted((a, b) => place(a) - place(b))
}
