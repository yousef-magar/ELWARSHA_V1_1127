export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { resumeBackups } = await import("@/server/services/backup");
  await resumeBackups().catch((e) => console.error("Backup check failed", e));
}
