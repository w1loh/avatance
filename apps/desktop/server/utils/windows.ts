import { execFile, spawn } from "node:child_process"
import { realpath } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { plainText } from "@avatance/shared"
import type { UnityProject } from "../../shared/types"
import { UserError } from "../lib/errors"
import { isInside } from "../lib/paths"
import { parseUnityProjects } from "../lib/unity-projects"

const systemRoot = (): string => {
	const root = process.env.SystemRoot ?? ""
	return /^[a-z]:\\[^"]*$/i.test(root) ? root.replace(/\\+$/, "") : "C:\\Windows"
}
export const systemDir = (): string => `${systemRoot()}\\System32`
export const systemTool = (name: "powershell" | "rundll32" | "explorer" | "reg"): string =>
	({
		powershell: `${systemDir()}\\WindowsPowerShell\\v1.0\\powershell.exe`,
		rundll32: `${systemDir()}\\rundll32.exe`,
		explorer: `${systemRoot()}\\explorer.exe`,
		reg: `${systemDir()}\\reg.exe`,
	})[name]

function start(tool: "powershell" | "rundll32", args: string[], env: Record<string, string> = {}): void {
	if (process.env.AVATANCE_NO_OPEN) return
	const child = spawn(systemTool(tool), args, {
		cwd: systemDir(),
		stdio: "ignore",
		windowsHide: true,
		env: { ...process.env, AVATANCE_UI_TOKEN: undefined, ...env },
	})
	child.on("error", () => console.error(`${tool} の起動に失敗しました。`))
	child.unref()
}

export function launch(file: string, args: string[]): void {
	if (process.env.AVATANCE_NO_OPEN) return
	const child = spawn(file, args, {
		cwd: dirname(file),
		stdio: "ignore",
		detached: true,
		env: { ...process.env, AVATANCE_UI_TOKEN: undefined },
	})
	child.on("error", () => console.error(`${file} の起動に失敗しました。`))
	child.unref()
}

export const openExternal = (target: string): void => start("rundll32", ["url.dll,FileProtocolHandler", target])

export function revealFile(path: string): void {
	if (/["\r\n]/.test(path)) throw new UserError("この場所は表示できません。")
	if (process.env.AVATANCE_NO_OPEN) return
	const child = spawn(systemTool("explorer"), [`/select,"${path}"`], {
		cwd: systemDir(),
		stdio: "ignore",
		windowsVerbatimArguments: true,
	})
	child.on("error", () => console.error("explorer.exe の起動に失敗しました。"))
	child.unref()
}

const UNITY = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$list = @(Get-CimInstance Win32_Process -Filter "Name='Unity.exe'" | ForEach-Object { [string]$_.CommandLine })
ConvertTo-Json -Compress -InputObject $list
`

export function unityProjects(): Promise<UnityProject[] | null> {
	if (process.env.AVATANCE_NO_OPEN) return Promise.resolve([])
	return new Promise((resolve) =>
		execFile(
			systemTool("powershell"),
			["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(UNITY, "utf16le").toString("base64")],
			{ cwd: systemDir(), windowsHide: true, timeout: 15_000 },
			(error, stdout) => {
				try {
					resolve(error ? null : parseUnityProjects(JSON.parse(stdout)))
				} catch {
					resolve(null)
				}
			},
		),
	)
}

const FOLDER = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
$owner = [IntPtr]::Zero
if ($env:FOLDER_OWNER) { try { $owner = (Get-Process -Id $env:FOLDER_OWNER).MainWindowHandle } catch {} }
$dialog = [Windows.Forms.OpenFileDialog]::new()
$dialog.Title = $env:FOLDER_TITLE
$dialog.InitialDirectory = $env:FOLDER_START
$any = [Reflection.BindingFlags]'Instance, Public, NonPublic'
$type = [Windows.Forms.FileDialog].Assembly.GetType('System.Windows.Forms.FileDialogNative+IFileDialog')
$native = [Windows.Forms.OpenFileDialog].GetMethod('CreateVistaDialog', $any).Invoke($dialog, @())
$null = [Windows.Forms.OpenFileDialog].GetMethod('OnBeforeVistaDialog', $any).Invoke($dialog, @($native))
$options = [uint32][Windows.Forms.FileDialog].GetMethod('GetOptions', $any).Invoke($dialog, @()) -bor 0x20 -bor 0x40
$null = $type.GetMethod('SetOptions').Invoke($native, @([uint32]$options))
$code = $type.GetMethod('Show').Invoke($native, @($owner))
if ($code -notin 0, -2147023673) { throw $code }
if ($code -eq 0) {
  $result = @($null)
  $null = $type.GetMethod('GetResult').Invoke($native, $result)
  $item = [Windows.Forms.FileDialog].Assembly.GetType('System.Windows.Forms.FileDialogNative+IShellItem')
  $name = [Enum]::ToObject([Windows.Forms.FileDialog].Assembly.GetType('System.Windows.Forms.FileDialogNative+SIGDN'), [int64]0x80058000)
  $parts = @($name, $null)
  $null = $item.GetMethod('GetDisplayName').Invoke($result[0], $parts)
  [Console]::Out.Write($parts[1])
}
`
let choosing: Promise<string | null> | null = null

export function chooseFolder(title: string, start: string): Promise<string | null> {
	if (process.env.AVATANCE_NO_OPEN) return Promise.resolve(null)
	return (choosing ??= new Promise<string | null>((resolve, reject) =>
		execFile(
			systemTool("powershell"),
			[
				"-NoProfile",
				"-STA",
				"-NonInteractive",
				"-EncodedCommand",
				Buffer.from(FOLDER, "utf16le").toString("base64"),
			],
			{
				cwd: systemDir(),
				env: {
					...process.env,
					AVATANCE_UI_TOKEN: undefined,
					FOLDER_TITLE: title,
					FOLDER_START: start,
					FOLDER_OWNER: process.env.AVATANCE_PARENT ? String(process.ppid) : "",
				},
				timeout: 600_000,
				windowsHide: true,
			},
			(error, stdout) =>
				error
					? reject(new UserError("フォルダの選択画面を開けません。フォルダの場所を直接入力してください。"))
					: resolve(stdout || null),
		),
	).finally(() => {
		choosing = null
	}))
}

const DOWNLOADS_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders"
const DOWNLOADS_ID = "{374DE290-123F-4565-9164-39C4925E467B}"
let downloads: Promise<string> | null = null

const readDownloads = (): Promise<string> =>
	new Promise((resolve) =>
		execFile(
			systemTool("reg"),
			["query", DOWNLOADS_KEY, "/v", DOWNLOADS_ID],
			{ cwd: systemDir(), windowsHide: true, timeout: 10_000 },
			(error, stdout) => {
				const value = error ? null : stdout.match(/REG_(?:EXPAND_)?SZ\s+(.+)/)?.[1]?.trim()
				const expanded = value?.replace(/%([^%]+)%/g, (all, name: string) => process.env[name] ?? all)
				resolve(expanded && !expanded.includes("%") ? expanded : join(homedir(), "Downloads"))
			},
		),
	)

export async function inDownloads(path: string): Promise<boolean> {
	downloads ??= process.env.AVATANCE_DOWNLOADS_DIR
		? Promise.resolve(process.env.AVATANCE_DOWNLOADS_DIR)
		: readDownloads()
	const [folder, parent] = await Promise.all([downloads.then((d) => realpath(d)), realpath(dirname(path))]).catch(
		() => [],
	)
	return !!folder && !!parent && isInside(folder, parent)
}

export function openUrl(url: string): void {
	const parsed = URL.parse(url)
	if (!parsed || !["https:", "vcc:"].includes(parsed.protocol)) throw new UserError("この URL は開けません。")
	openExternal(parsed.href)
}

const TOAST = `
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$text = $xml.GetElementsByTagName('text')
$null = $text.Item(0).AppendChild($xml.CreateTextNode($env:TOAST_TITLE))
$null = $text.Item(1).AppendChild($xml.CreateTextNode($env:TOAST_BODY))
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:TOAST_APP).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
`
const POWERSHELL_APP = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe"

export function notify(title: string, body: string): void {
	start(
		"powershell",
		["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(TOAST, "utf16le").toString("base64")],
		{
			TOAST_TITLE: title,
			TOAST_BODY: plainText(body),
			TOAST_APP: process.env.AVATANCE_APP_ID || POWERSHELL_APP,
		},
	)
}
