import type { Theme } from "vitepress"
import DefaultTheme from "vitepress/theme-without-fonts"
import AlcomFigure from "./AlcomFigure.vue"
import AppShot from "./AppShot.vue"
import FileLink from "./FileLink.vue"
import FlowFigure from "./FlowFigure.vue"
import IndexFigure from "./IndexFigure.vue"
import IndexSequence from "./IndexSequence.vue"
import Landing from "./Landing.vue"
import Layout from "./Layout.vue"
import Step from "./Step.vue"
import UnityFigure from "./UnityFigure.vue"
import "@fontsource/poppins/400.css"
import "@fontsource/poppins/500.css"
import "@fontsource/poppins/600.css"
import "@fontsource/poppins/700.css"
import "@fontsource-variable/m-plus-2"
import "./style.css"

export default {
	extends: DefaultTheme,
	Layout,
	enhanceApp({ app }) {
		app.component("AppShot", AppShot)
		app.component("Step", Step)
		app.component("AlcomFigure", AlcomFigure)
		app.component("FileLink", FileLink)
		app.component("FlowFigure", FlowFigure)
		app.component("IndexFigure", IndexFigure)
		app.component("IndexSequence", IndexSequence)
		app.component("UnityFigure", UnityFigure)
		app.component("Landing", Landing)
	},
} satisfies Theme
