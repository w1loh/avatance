import type { UnityProject } from "../../shared/types"

const projectPath = (command: string) => {
	const match = command.match(/"?-(?:projectPath|createProject)"?(?:\s+|=)(?:"([^"]+)"|(\S+))/i)
	return (match?.[1] ?? match?.[2] ?? "").replace(/[\\/]+$/, "")
}

export const parseUnityProjects = (commands: (string | null)[]): UnityProject[] =>
	commands
		.filter((command) => !/\s"?-batchmode\b/i.test(command ?? ""))
		.map((command) => {
			const path = projectPath(command ?? "")
			return { name: path.split(/[\\/]/).pop()!, path }
		})
		.sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true }))
