import { prisma } from "../db.js";
import type { UploadRepository } from "./types.js";

export const uploadRepository: UploadRepository = {
  findSolicitation(id) {
    return prisma.solicitation.findUnique({
      where: { id },
      select: { id: true, dueDate: true }
    });
  },
  async createUpload(upload) {
    await prisma.multipartUpload.create({ data: upload });
  },
  findUpload(id) {
    return prisma.multipartUpload.findUnique({ where: { id } });
  },
  async completeUploadWithFile(input) {
    await prisma.$transaction([
      prisma.submissionFile.create({
        data: {
          uploadId: input.uploadId,
          solicitationId: input.solicitationId,
          userId: input.userId,
          objectKey: input.objectKey,
          fileName: input.fileName,
          contentType: input.contentType,
          fileSize: input.fileSize,
          checksumSha256: input.checksumSha256
        }
      }),
      prisma.multipartUpload.update({
        where: { id: input.uploadId },
        data: { status: "COMPLETED", completedAt: new Date() }
      })
    ]);
  }
};
