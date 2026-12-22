import jwt from "jsonwebtoken";
import { requiredEnv, SUBMISSION_GRACE_MS } from "../config.js";

export type SubmissionWindowClaims = {
  sub: string;
  solicitationId: string;
  uploadId: string;
  dueDateMs: number;
  graceUntilMs: number;
};

export function createSubmissionWindowToken(
  userId: string,
  solicitationId: string,
  uploadId: string,
  dueDate: Date,
  now: number
): string {
  const dueDateMs = dueDate.getTime();
  const graceUntilMs = dueDateMs + SUBMISSION_GRACE_MS;
  return jwt.sign(
    {
      solicitationId,
      uploadId,
      dueDateMs,
      graceUntilMs,
      iat: Math.floor(now / 1000)
    },
    requiredEnv("JWT_SECRET"),
    {
      subject: userId,
      expiresIn: Math.ceil(graceUntilMs / 1000) - Math.floor(now / 1000)
    }
  );
}

export function verifySubmissionWindowToken(
  token: string,
  now: number
): SubmissionWindowClaims {
  const claims = jwt.verify(token, requiredEnv("JWT_SECRET"), {
    clockTimestamp: Math.floor(now / 1000)
  }) as jwt.JwtPayload;
  if (
    typeof claims.sub !== "string" ||
    typeof claims.solicitationId !== "string" ||
    typeof claims.uploadId !== "string" ||
    typeof claims.dueDateMs !== "number" ||
    typeof claims.graceUntilMs !== "number" ||
    now > claims.graceUntilMs
  ) {
    throw new Error("Submission window token is invalid or expired");
  }
  return claims as SubmissionWindowClaims;
}
