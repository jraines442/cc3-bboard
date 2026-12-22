import type { ApiError } from "@cc3-bboard/contracts";
import { Prisma } from "@prisma/client";
import type {
  ErrorRequestHandler,
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from "express";
import { z, ZodError, type ZodTypeAny } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "Not found") => new HttpError(404, what);

/** Express 4 doesn't catch rejected promises; route them to the error handler. */
export const route =
  (
    handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
  ): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };

export const parse = <S extends ZodTypeAny>(
  schema: S,
  value: unknown,
): z.output<S> => schema.parse(value);

const cuidLike = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/** Validates route params; `req.params` values are typed loosely by @types/express. */
export function params<K extends string>(
  req: Request,
  ...keys: K[]
): Record<K, string> {
  const raw = req.params as Record<string, unknown>;
  const out = {} as Record<K, string>;
  for (const key of keys) {
    const result = cuidLike.safeParse(raw[key]);
    if (!result.success) throw new HttpError(404, "Not found");
    out[key] = result.data;
  }
  return out;
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  _next,
) => {
  if (error instanceof ZodError) {
    const body: ApiError = {
      error: "Invalid request",
      issues: error.issues.map((i) => ({ path: i.path, message: i.message })),
    };
    res.status(400).json(body);
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message } satisfies ApiError);
    return;
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    res.status(409).json({ error: "Already exists" } satisfies ApiError);
    return;
  }
  console.error(error);
  res.status(500).json({ error: "Internal server error" } satisfies ApiError);
};
