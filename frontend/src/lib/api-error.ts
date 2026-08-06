export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | undefined,
    message: string,
    public readonly errors?: unknown[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}
