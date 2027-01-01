/** An expected failure with a message that is safe to show the user. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
export const notFound = (what = "السجل") => new AppError(404, "NOT_FOUND", `لم يُعثر على ${what}`);
