import { withBase } from "vitepress"

export const plainArt = (): Record<string, string> => ({
	"--light": `url(${withBase("/shots/plain-light.webp")})`,
	"--dark": `url(${withBase("/shots/plain-dark.webp")})`,
})
