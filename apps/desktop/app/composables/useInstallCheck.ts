import type { Ref } from "vue"
import type { InstallCheck } from "~~/shared/types"
import type { InstallableRelease } from "~/utils/releases"

const NONE: InstallCheck = { needs: [], variants: [] }

export function useInstallCheck(
	project: Readonly<Ref<string>>,
	chosen: Readonly<Ref<{ release: InstallableRelease }[]>>,
) {
	const { tryRead } = useNotice()
	const check = shallowRef(NONE)
	const checking = ref(false)
	const releases = computed(() => [...new Set(chosen.value.map(({ release }) => release))])
	const key = computed(() => [project.value, ...releases.value.map((r) => JSON.stringify(r.target))].join("\n"))
	let latest = 0
	watch(key, async () => {
		const id = ++latest
		check.value = NONE
		checking.value = !!project.value && releases.value.length > 0
		if (!checking.value) return
		const found = await tryRead(() =>
			api<InstallCheck>("POST", `/projects/${project.value}/check`, {
				items: releases.value.map((r) => r.target),
			}),
		)
		if (id !== latest) return
		if (found.ok) check.value = found.value
		checking.value = false
	})
	return { check, checking }
}
