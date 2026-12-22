export function logRequest(method: string, path: string, status: number, requestId: string): void {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  console.log(`${method} ${path} ${status} ${requestId}`);
}
