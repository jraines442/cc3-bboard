import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { requiredEnv } from "./config.js";

export type AuthUser = { id: string; role: string };
export type AuthenticatedRequest = Request & { user: AuthUser };

export function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction
): void {
  const authorization = request.header("authorization");
  const bearer = authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!bearer) {
    response.status(401).json({ error: "Authentication required" });
    return;
  }

  let claims: string | jwt.JwtPayload;
  try {
    claims = jwt.verify(bearer, requiredEnv("JWT_SECRET"));
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      response.status(401).json({ error: "Invalid authentication token" });
      return;
    }
    next(error);
    return;
  }
  if (
    typeof claims === "string" ||
    typeof claims.sub !== "string" ||
    typeof claims.role !== "string"
  ) {
    response.status(401).json({ error: "Invalid authentication token" });
    return;
  }
  (request as AuthenticatedRequest).user = { id: claims.sub, role: claims.role };
  next();
}
