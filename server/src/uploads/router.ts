import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../auth.js";
import { requireAuth } from "../auth.js";
import { multipartStorage } from "./awsStorage.js";
import { uploadRepository } from "./prismaRepository.js";
import { MultipartUploadService, UploadError } from "./service.js";

const router = Router();
const service = new MultipartUploadService(uploadRepository, multipartStorage);

const initSchema = z.object({
  solicitationId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  fileSize: z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
});
const signPartSchema = z.object({
  uploadId: z.string().uuid(),
  partNumber: z.number().int().positive(),
  submissionWindowToken: z.string().min(1)
});
const completeSchema = z.object({
  uploadId: z.string().uuid(),
  submissionWindowToken: z.string().min(1),
  parts: z.array(
    z.object({
      partNumber: z.number().int().positive(),
      etag: z.string().min(1)
    })
  ),
  checksumSha256: z.string()
});

router.use(requireAuth);
router.post("/init", async (request, response, next) => {
  try {
    const body = initSchema.parse(request.body);
    const user = (request as AuthenticatedRequest).user;
    response.status(201).json(
      await service.init({ ...body, userId: user.id, role: user.role })
    );
  } catch (error) {
    next(error);
  }
});
router.post("/sign-part", async (request, response, next) => {
  try {
    const body = signPartSchema.parse(request.body);
    const user = (request as AuthenticatedRequest).user;
    response.json(await service.signPart({ ...body, userId: user.id }));
  } catch (error) {
    next(error);
  }
});
router.post("/complete", async (request, response, next) => {
  try {
    const body = completeSchema.parse(request.body);
    const user = (request as AuthenticatedRequest).user;
    response.json(await service.complete({ ...body, userId: user.id }));
  } catch (error) {
    next(error);
  }
});

export function uploadErrorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  next: NextFunction
) {
  if (error instanceof UploadError) {
    response.status(error.status).json({ error: error.message });
  } else if (error instanceof z.ZodError) {
    response.status(400).json({ error: "Invalid request", details: error.issues });
  } else {
    next(error);
  }
}

export default router;
