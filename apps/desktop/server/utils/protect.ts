import { spawn } from "node:child_process"
import type { Vault } from "../lib/seller/keys"
import { systemDir, systemTool } from "./windows"

const script = (method: string) => `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$data = [Convert]::FromBase64String([Console]::In.ReadLine())
$result = [Security.Cryptography.ProtectedData]::${method}($data, [Text.Encoding]::ASCII.GetBytes('avatance-key'), 'CurrentUser')
[Console]::Out.WriteLine([Convert]::ToBase64String($result))
`

const run = (method: "Protect" | "Unprotect", input: string) =>
	new Promise<string>((resolve, reject) => {
		const child = spawn(
			systemTool("powershell"),
			[
				"-NoProfile",
				"-NonInteractive",
				"-EncodedCommand",
				Buffer.from(script(method), "utf16le").toString("base64"),
			],
			{ cwd: systemDir(), windowsHide: true, timeout: 30_000, stdio: ["pipe", "pipe", "ignore"] },
		)
		let output = ""
		child.stdout.setEncoding("ascii").on("data", (text: string) => {
			output += text
		})
		child.on("error", reject)
		child.on("close", (code) =>
			code === 0 && output.trim() ? resolve(output.trim()) : reject(new Error("鍵の保護に失敗しました。")),
		)
		child.stdin.on("error", () => {})
		child.stdin.end(`${input}\n`)
	})

export const vault: Vault = {
	protect: (data) => run("Protect", data.toString("base64")),
	unprotect: async (data) => Buffer.from(await run("Unprotect", data), "base64"),
}
