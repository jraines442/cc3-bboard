export const PART_SIZE_BYTES = 10 * 1024 * 1024;
export const SUBMISSION_GRACE_MS = 5 * 60 * 1000;
export const MAX_PARTS = 10_000;

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
