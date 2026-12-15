export class UserError extends Error {
	constructor(
		message: string,
		readonly status = 400,
		readonly detail?: unknown,
	) {
		super(message)
		this.name = "UserError"
	}
}
