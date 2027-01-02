const MB = 1024 * 1024

export interface LookLimits {
	models: number
	pieces: number
	entries: number
	sources: number
	textures: number
}

export const PREFAB_LIMITS: LookLimits = {
	models: 32,
	pieces: 1024,
	entries: 200_000,
	sources: 128 * MB,
	textures: 64,
}
export const WORLD_LIMITS: LookLimits = {
	models: 4096,
	pieces: 20_000,
	entries: 4_000_000,
	sources: 512 * MB,
	textures: 256,
}
