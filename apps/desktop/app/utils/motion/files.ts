const KINDS = ["anim", "bvh", "fbx", "glb", "vrma"] as const

export type MotionKind = (typeof KINDS)[number]
export const MOTION_FILES = KINDS.map((kind) => `.${kind}`)
export const isMotionKind = (kind: string): kind is MotionKind => KINDS.some((known) => known === kind)
