import type { Vec } from "./matrix"

export interface Arm {
	upper: Vec
	lower: Vec
}

export interface Motion {
	id: string
	label: string
	arm?: Arm
	still?: boolean
	pack?: "kaykit"
}

export const MOTIONS: Motion[] = [
	{ id: "stand", label: "自然に立つ", arm: { upper: [0.22, -1, 0], lower: [0.12, -1, 0.14] } },
	{ id: "spread", label: "T ポーズ", arm: { upper: [1, 0, 0], lower: [1, 0, 0] } },
	{ id: "waist", label: "腰に手を当てる", arm: { upper: [0.7, -0.75, -0.2], lower: [-0.75, -0.5, 0.35] } },
	{ id: "cheer", label: "両手を上げる", arm: { upper: [0.45, 1, 0], lower: [0.15, 1, 0.05] } },
	{ id: "idle", label: "待機" },
	{ id: "wave", label: "手を振る", pack: "kaykit" },
	{ id: "talk", label: "会話" },
	{ id: "fold", label: "腕を組む" },
	{ id: "walk", label: "歩行" },
	{ id: "formal", label: "姿勢よく歩く" },
	{ id: "jog", label: "走る" },
	{ id: "dance", label: "ダンス" },
	{ id: "sit", label: "椅子に座る" },
	{ id: "chat", label: "座って会話" },
	{ id: "crouch", label: "しゃがむ" },
	{ id: "lie", label: "寝転ぶ", pack: "kaykit" },
]

export function arrange<T extends { id: string }>(motions: T[], order: string[]): T[] {
	const places = new Map(order.map((id, i) => [id, i]))
	const place = ({ id }: T) => places.get(id) ?? order.length
	return motions.toSorted((a, b) => place(a) - place(b))
}
