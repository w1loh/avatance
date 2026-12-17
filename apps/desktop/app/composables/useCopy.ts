export function useCopy() {
	const { toast } = useNotice()
	return async (text: string): Promise<boolean> => {
		try {
			await navigator.clipboard.writeText(text)
			return true
		} catch {
			toast("コピーできません。文字を選択してコピーしてください。", true)
			return false
		}
	}
}
