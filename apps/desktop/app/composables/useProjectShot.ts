import type { Portrait, ProjectAvatar } from "~~/shared/types"
import { totalStats } from "~/utils/stats"

interface ProjectShot {
	mount: (canvas: HTMLCanvasElement) => void
	label: Readonly<Ref<string>>
	shown: Readonly<Ref<boolean>>
	done: Promise<void>
	draw: () => Portrait | null
}

function useAvatarShot(projectId: string, { key }: ProjectAvatar): ProjectShot {
	const stage = useModelStage()
	const { problem, label, figure, done } = useModelLoader(stage)(
		{ base: `/api/projects/${projectId}`, path: key, pack: null, prefab: true },
		{ leads: true },
	)
	function draw(): Portrait | null {
		const shown = figure.value
		const image = shown && !problem.value ? stage.picture() : null
		if (!image) return null
		const { stats } = shown!
		const load = stats ? totalStats([{ id: "", stats, shown: stage.motion.frames.get(shown!)?.shown }]) : null
		return { image, face: stage.face(), load }
	}
	return { mount: stage.mount, label, shown: stage.ready, done, draw }
}

function useWorldShot(projectId: string, { key }: ProjectAvatar): ProjectShot {
	const { mount, ready, picture, loading } = useWorldStage(worldRequest(projectId, key))
	function draw(): Portrait | null {
		const image = loading.problem.value ? null : picture()
		return image ? { image, face: null, load: null } : null
	}
	return { mount, label: loading.label, shown: ready, done: loading.done, draw }
}

export const useProjectShot = (projectId: string, avatar: ProjectAvatar) =>
	(avatar.world ? useWorldShot : useAvatarShot)(projectId, avatar)
