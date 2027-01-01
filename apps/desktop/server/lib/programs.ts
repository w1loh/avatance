import type { AutoKind, PowerKind } from "../../shared/types"

export interface Program {
	auto: AutoKind[]
	powers: PowerKind[]
}

export const SOURCE_CODE = /\.cs$/i
export const PROGRAM_SIZE = 2 * 1024 * 1024
export const UNREAD: Program = { auto: [], powers: ["unread"] }

const TOKENS =
	/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|[$@]{0,2}"""[\s\S]*?(?:"""|$)|(?:\$@|@\$?)"(?:""|[^"])*"?|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g
const LONG_LITERAL = /^[$@]*"+[A-Za-z0-9+/=\s]{600,}"+$/

const AUTO: [AutoKind, RegExp][] = [
	[
		"load",
		/\b(?:InitializeOnLoad|InitializeOnLoadMethod|InitializeOnEnterPlayMode|DidReloadScripts)(?:Attribute)?\b/,
	],
	["import", /\b(?:AssetPostprocessor|AssetModificationProcessor|ScriptedImporter)\b/],
	["scene", /\b(?:ExecuteInEditMode|ExecuteAlways)(?:Attribute)?\b/],
	[
		"build",
		/\b(?:IPreprocessBuildWithReport|IPostprocessBuildWithReport|IProcessSceneWithReport|IVRCSDKPreprocessAvatarCallback|IVRCSDKPostprocessAvatarCallback|IVRCSDKBuildRequestedCallback|PostProcessBuild|PostProcessScene)\b/,
	],
]
const POWERS: [PowerKind, RegExp][] = [
	[
		"network",
		/\b(?:UnityWebRequest\w*|WebClient|HttpClient|HttpWebRequest|WebRequest|TcpClient|UdpClient|WebSocket|ClientWebSocket)\b|\bSystem\s*\.\s*Net\s*\.\s*Sockets\b/,
	],
	[
		"process",
		/\bProcess\s*\.\s*Start\b|\bProcessStartInfo\b|\bnew\s+(?:System\s*\.\s*Diagnostics\s*\.\s*)?Process\b/,
	],
	[
		"outside",
		/\bSpecialFolder\b|\bGetFolderPath\b|\bGetEnvironmentVariables?\b|\bExpandEnvironmentVariables\b|\bGetTempPath\b|\bGetLogicalDrives\b/,
	],
	["registry", /\bMicrosoft\s*\.\s*Win32\b|\bRegistryKey\b/],
	[
		"load",
		/\bAssembly\s*\.\s*(?:Load\w*|UnsafeLoadFrom)\b|\bAppDomain\b[^;{}]{0,80}\.\s*Load\b|\bDllImport(?:Attribute)?\b|\bCSharpCodeProvider\b|\bReflection\s*\.\s*Emit\b/,
	],
]

const matched = <T>(rules: [T, RegExp][], code: string) =>
	rules.flatMap(([kind, pattern]) => (pattern.test(code) ? [kind] : []))

export function scanProgram(text: string): Program {
	let hidden = false
	const code = text.replace(TOKENS, (token) => {
		hidden ||= LONG_LITERAL.test(token)
		return token.startsWith("/") ? " " : '""'
	})
	return { auto: matched(AUTO, code), powers: [...matched(POWERS, code), ...(hidden ? (["hidden"] as const) : [])] }
}

const MARKS: [number[], string][] = [
	[[0xff, 0xfe], "utf-16le"],
	[[0xfe, 0xff], "utf-16be"],
]
const isBinary = (data: Buffer) => data.subarray(0, 1024).includes(0)
const isData = (data: Buffer) => /^(?:%YAML|---|; FBX|\s*[{<])/.test(data.toString("latin1", 0, 16))

export function readProgram(data: Buffer): Program | null {
	const encoding = MARKS.find(([mark]) => mark.every((byte, i) => data[i] === byte))?.[1]
	if (!encoding && (isBinary(data) || isData(data))) return null
	return scanProgram(new TextDecoder(encoding ?? "utf-8").decode(data))
}
