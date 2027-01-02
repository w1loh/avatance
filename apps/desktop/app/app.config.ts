export default defineAppConfig({
	ui: {
		button: {
			slots: { base: "font-normal whitespace-nowrap" },
			defaultVariants: { variant: "outline" },
			compoundVariants: [
				{ size: "sm", class: "min-h-7 px-3 py-0.5 text-sm" },
				{
					color: "neutral",
					variant: "outline",
					class: "bg-transparent disabled:bg-transparent active:bg-accented",
				},
				{ color: "neutral", variant: "soft", class: "bg-accented hover:bg-accented" },
				{ color: "neutral", variant: "link", class: "text-default hover:text-default active:text-default" },
				{ variant: "link", class: "min-h-0 p-0 text-left whitespace-normal hover:underline" },
				{ size: "sm", square: true, class: "justify-center p-0 w-7" },
			],
		},
		input: { slots: { root: "w-full" } },
		textarea: { slots: { root: "w-full" }, compoundVariants: [{ size: "sm", class: "text-sm/5" }] },
		select: {
			slots: {
				base: "w-full",
				item: "text-sm",
				content: "z-20 min-w-fit max-h-[min(24rem,var(--reka-select-content-available-height))]",
			},
		},
		selectMenu: { slots: { base: "w-full", item: "text-sm", content: "z-20" } },
		inputTags: {
			slots: {
				root: "w-full gap-x-2 gap-y-0.5 py-0.5",
				item: "bg-transparent ring-0 px-0 font-normal text-sm/5 data-[state=active]:bg-accented",
				input: "min-w-16 py-0.5",
			},
			compoundVariants: [{ size: "sm", class: { root: "py-0.5", item: "text-sm/5" } }],
		},
		checkbox: { slots: { root: "items-center", label: "font-normal", wrapper: "text-sm" } },
		formField: { slots: { label: "font-normal" } },
		tooltip: { slots: { content: "z-30 h-auto max-w-75 px-3 py-2", text: "whitespace-normal leading-relaxed" } },
		dropdownMenu: { slots: { item: "text-sm", itemDescription: "whitespace-normal text-xs", content: "z-20" } },
		popover: { slots: { content: "z-20" } },
		modal: {
			slots: {
				overlay: "inset-0 top-(--bar) z-10",
				content: "modal z-10 divide-y-0 bg-(--bg) ring-accented",
				header: "min-h-0 py-2 pl-5 pr-2.5 sm:px-5 sm:pr-2.5",
				title: "text-[15px] font-semibold wrap-anywhere",
				wrapper: "min-w-0 flex-1",
				close: "static text-muted",
				body: "grid gap-3 content-start grid-cols-[minmax(0,1fr)] px-5 pt-1.5 pb-3 sm:px-5 sm:pt-1.5 sm:pb-3",
				footer: "gap-2 px-5 pt-2.5 pb-4 sm:px-5",
			},
			compoundVariants: [
				{ overlay: true, class: { overlay: "bg-black/40" } },
				{
					scrollable: false,
					fullscreen: false,
					class: {
						content:
							"max-w-(--wide) top-[calc(50%+var(--bar)/2)] max-h-[calc(100vh-var(--bar)-40px)] sm:max-h-[calc(100vh-var(--bar)-40px)]",
					},
				},
			],
		},
		toast: {
			slots: {
				root: "px-3.5 py-2 bg-inverted ring-0",
				wrapper: "w-auto min-w-0",
				title: "text-inverted font-normal wrap-anywhere",
				icon: "size-4 mt-0.5 text-inverted",
			},
			variants: {
				color: { error: { root: "bg-error", icon: "text-inverted" }, neutral: { icon: "text-inverted" } },
			},
		},
		tabs: {
			slots: {
				root: "w-auto gap-0",
				list: "w-max border-b-0 p-0",
				indicator: "hidden",
				trigger:
					"flex-none min-h-9 px-2.5 py-0 rounded-none font-normal text-sm border-b-2 border-transparent data-[state=active]:border-inverted data-[state=active]:text-default",
			},
		},
	},
})
