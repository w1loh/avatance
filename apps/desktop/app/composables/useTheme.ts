export type Theme = "light" | "dark"
export type ThemeChoice = Theme | "system"

const NEXT: Record<ThemeChoice, ThemeChoice> = { system: "light", light: "dark", dark: "system" }
const NAMES: Record<ThemeChoice, string> = { system: "システム", light: "ライト", dark: "ダーク" }
const ICONS: Record<ThemeChoice, string> = {
	system: "i-lucide-sun-moon",
	light: "i-lucide-sun",
	dark: "i-lucide-moon",
}

const media = matchMedia("(prefers-color-scheme: dark)")
const stored = localStorage.getItem("theme")
const choice = ref<ThemeChoice>(stored === "light" || stored === "dark" ? stored : "system")
const system = ref<Theme>(media.matches ? "dark" : "light")
const theme = computed<Theme>(() => (choice.value === "system" ? system.value : choice.value))

media.addEventListener("change", () => (system.value = media.matches ? "dark" : "light"))
watch(theme, (next, old) => document.documentElement.classList.replace(old, next))

export const useTheme = () => ({
	theme,
	name: computed(() => NAMES[choice.value]),
	icon: computed(() => ICONS[choice.value]),
	nextName: computed(() => NAMES[NEXT[choice.value]]),
	toggle() {
		choice.value = NEXT[choice.value]
		if (choice.value === "system") localStorage.removeItem("theme")
		else localStorage.setItem("theme", choice.value)
		void setWindowTheme(choice.value === "system" ? null : choice.value)
	},
})
