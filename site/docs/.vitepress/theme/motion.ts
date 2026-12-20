import type gsapType from "gsap"
import type { SectionId } from "./sections"

type Timeline = gsap.core.Timeline
type Scene = (tl: Timeline, find: (query: string) => HTMLElement[], gsap: typeof gsapType, wide: boolean) => void

const lift = { y: 28, opacity: 0, duration: 0.7, stagger: 0.08, ease: "power3.out" }

const pictured: Scene = (tl, find) => {
	tl.from(find(".copy > *"), lift)
		.from(find(".stage"), { x: 80, opacity: 0, duration: 0.8, ease: "power3.out" }, 0)
		.from(
			find(".filters button"),
			{ x: -18, opacity: 0, duration: 0.4, stagger: 0.09, ease: "power3.out", clearProps: "all" },
			0.5,
		)
}

const SCENES: Record<SectionId, Scene> = {
	top(tl, find, gsap) {
		const tiles = find(".tile")
		tl.set(find(".stage"), { opacity: 1 })
			.from(find(".stage .shot"), { opacity: 0, duration: 0.6 }, 0)
			.from(find(".slot"), { opacity: 0, duration: 0.4 }, 0)
			.from(
				tiles,
				{
					x: () => gsap.utils.random(-innerWidth * 0.62, innerWidth * 0.18),
					y: () => gsap.utils.random(-innerHeight * 0.55, innerHeight * 0.55),
					rotation: () => gsap.utils.random(-28, 28),
					scale: () => gsap.utils.random(0.7, 1.25),
					duration: 1.5,
					ease: "expo.inOut",
					stagger: { each: 0.05, from: "random" },
				},
				0.15,
			)
			.to([...tiles, ...find(".slot")], { opacity: 0, duration: 0.2 })
	},
	problems(tl, find, _gsap, wide) {
		tl.from(find("h2"), lift)
			.from(find("li p"), { ...lift, stagger: 0.12 }, 0.15)
			.from(
				find("li i"),
				{ [wide ? "scaleX" : "scaleY"]: 0, duration: 0.6, stagger: 0.12, ease: "power2.inOut" },
				0.8,
			)
			.from(
				find("li a"),
				{ x: wide ? -32 : 0, opacity: 0, duration: 0.6, stagger: 0.12, ease: "power3.out" },
				1.15,
			)
	},
	flow(tl, find, _gsap, wide) {
		tl.from(find("h2"), lift)
		const arrows = find(".flow-arrow")
		find(".flow-step").forEach((step, i) => {
			const at = 0.2 + i * 0.85
			tl.from(step.children, { y: 20, opacity: 0, duration: 0.5, stagger: 0.08, ease: "power3.out" }, at)
			const arrow = arrows[i]
			if (arrow)
				tl.from(
					arrow.querySelector("i")!,
					{ [wide ? "scaleX" : "scaleY"]: 0, duration: 0.4, ease: "power2.inOut" },
					at + 0.5,
				).from(arrow.querySelector("span")!, { opacity: 0, duration: 0.25 }, at + 0.6)
		})
	},
	add: pictured,
	search: pictured,
	manage: pictured,
	projects: pictured,
	sets: pictured,
	alcom(tl, find) {
		tl.from(find(".copy > *"), lift)
			.from(
				find(".link-pane, .alcom"),
				{ y: 32, stagger: 0.15, opacity: 0, duration: 0.6, ease: "power3.out" },
				0.2,
			)
			.from(
				find(".alcom tbody tr"),
				{ x: -24, opacity: 0, duration: 0.4, stagger: 0.09, ease: "power3.out" },
				0.55,
			)
			.from(find(".alcom-new"), { scale: 0.7, opacity: 0, duration: 0.45, ease: "back.out(2)" }, 1.3)
	},
	unity(tl, find, _gsap, wide) {
		tl.from(find(".copy > *"), lift)
			.from(find(".unity-source"), { x: -48, opacity: 0, duration: 0.7, ease: "power3.out" }, 0.2)
			.from(find(".hop span, .hop small"), { opacity: 0, duration: 0.3 }, 0.9)
			.from(find(".hop i"), { [wide ? "scaleX" : "scaleY"]: 0, duration: 0.5, ease: "power2.inOut" }, 0.9)
			.from(
				find(".unity-target, .or"),
				{ x: 40, opacity: 0, duration: 0.6, stagger: 0.25, ease: "power3.out" },
				1.3,
			)
			.from(find(".unity-window li"), { x: -14, opacity: 0, duration: 0.3, stagger: 0.06 }, 1.6)
	},
	index(tl, find, _gsap, wide) {
		const line = { [wide ? "scaleX" : "scaleY"]: 0, duration: 0.5, ease: "power2.inOut" }
		tl.from(find(".copy > *"), lift).from(
			find(".actor, .place"),
			{ y: 24, opacity: 0, duration: 0.5, stagger: 0.08, ease: "power3.out" },
			0.2,
		)
		;[".store", ".post", ".look", ".take"].forEach((name, i) => {
			const at = 0.9 + i * 0.65
			tl.from(find(`${name} i`), line, at).from(find(`${name} span`), { opacity: 0, duration: 0.35 }, at + 0.15)
		})
		tl.from(find(".sign"), { y: -18, opacity: 0, duration: 0.45, ease: "back.out(1.6)" }, 1.95).from(
			find(".open"),
			{ scale: 0.6, duration: 0.5, ease: "back.out(2)" },
			2.95,
		)
	},
	sequence(tl, find, _gsap, wide) {
		tl.from(find(".copy > *"), lift).from(
			find(".sequence-head span"),
			{ y: -14, opacity: 0, duration: 0.4, stagger: 0.06 },
			0.2,
		)
		find(".sequence li").forEach((step, i) => {
			const at = 0.6 + i * 0.3
			tl.from(step.querySelectorAll("p, em"), { opacity: 0, x: -16, duration: 0.35 }, at)
			if (wide)
				tl.from(step.querySelector(".track i")!, { scaleX: 0, duration: 0.4, ease: "power2.inOut" }, at + 0.05)
		})
	},
	plain(tl, find) {
		tl.from(find(".copy > *"), lift).from(find("tr"), { ...lift, stagger: 0.08 }, 0.2)
	},
	others(tl, find) {
		tl.from(find("h2"), lift).from(find("li"), { ...lift, stagger: 0.12 }, 0.15)
	},
	limits(tl, find) {
		tl.from(find("h2"), lift).from(find("dl > div"), { ...lift, stagger: 0.14 }, 0.15)
	},
	about(tl, find) {
		tl.from(find(".copy > *"), lift).from(find("dl > div"), { ...lift, stagger: 0.1 }, 0.2)
	},
}

export function animate(root: HTMLElement): () => void {
	const scenes = [...root.querySelectorAll<HTMLElement>(".scene")]
	const timelines = new Map<Element, Timeline>()
	const seen = new Set<Element>()
	const observer = new IntersectionObserver(
		(entries) => {
			for (const { isIntersecting, target } of entries) {
				if (!isIntersecting) continue
				seen.add(target)
				timelines.get(target)?.play()
			}
		},
		{ rootMargin: "0px 0px -25% 0px" },
	)
	for (const scene of scenes) observer.observe(scene)
	let media: gsap.MatchMedia | undefined
	let closed = false
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) root.classList.add("ready")
	else
		void import("gsap")
			.then(({ default: gsap }) => {
				if (closed) return
				media = gsap.matchMedia(root)
				media.add({ wide: "(min-width: 1024px)", narrow: "(max-width: 1023px)" }, (context) => {
					for (const scene of scenes) {
						const tl = gsap.timeline({ paused: true })
						SCENES[scene.id as SectionId]?.(
							tl,
							(query) => [...scene.querySelectorAll<HTMLElement>(query)],
							gsap,
							!!context.conditions!.wide,
						)
						timelines.set(scene, tl)
						if (seen.has(scene)) tl.play()
					}
				})
			})
			.finally(() => root.classList.add("ready"))
	return () => {
		closed = true
		observer.disconnect()
		media?.revert()
	}
}
