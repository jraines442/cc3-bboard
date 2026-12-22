import { useRef, useState } from "react";
import { sha256File } from "../lib/fileChecksum.js";

type UploadStatus = "queued" | "uploading" | "paused" | "complete" | "error";
type Part = { partNumber: number; etag: string };
type UploadSession = {
  uploadId: string;
  submissionWindowToken: string;
  partSizeBytes: number;
};
type UploadFile = {
  id: string;
  file: File;
  status: UploadStatus;
  progress: number;
  error?: string;
};

type Props = {
  solicitationId: string;
  authToken: string;
};

function requestJson<T>(url: string, authToken: string, body: unknown): Promise<T> {
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${authToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  }).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Upload request failed");
    return payload as T;
  });
}

function putPart(
  url: string,
  blob: Blob,
  onProgress: (loaded: number) => void,
  registerRequest: (xhr: XMLHttpRequest | null) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    registerRequest(xhr);
    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    };
    xhr.onload = () => {
      registerRequest(null);
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Part upload failed (${xhr.status})`));
        return;
      }
      const etag = xhr.getResponseHeader("ETag");
      if (!etag) {
        reject(new Error("Object storage did not expose the uploaded part ETag"));
        return;
      }
      resolve(etag);
    };
    xhr.onerror = () => {
      registerRequest(null);
      reject(new Error("Network error while uploading a part"));
    };
    xhr.onabort = () => {
      registerRequest(null);
      reject(new DOMException("Upload paused", "AbortError"));
    };
    xhr.send(blob);
  });
}

export function MultipartUploadWidget({ solicitationId, authToken }: Props) {
  const [files, setFiles] = useState<UploadFile[]>([]);
  const sessions = useRef(new Map<string, UploadSession>());
  const uploadedParts = useRef(new Map<string, Part[]>());
  const requests = useRef(new Map<string, XMLHttpRequest>());
  const paused = useRef(new Set<string>());
  const active = useRef(new Set<string>());

  function updateFile(id: string, update: Partial<UploadFile>) {
    setFiles((current) =>
      current.map((item) => (item.id === id ? { ...item, ...update } : item))
    );
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    setFiles((current) => [
      ...current,
      ...Array.from(fileList, (file) => ({
        id: crypto.randomUUID(),
        file,
        status: "queued" as const,
        progress: 0
      }))
    ]);
  }

  async function upload(id: string) {
    const entry = files.find((item) => item.id === id);
    if (!entry || active.current.has(id)) return;
    active.current.add(id);
    paused.current.delete(id);
    updateFile(id, { status: "uploading", error: undefined });
    try {
      let session = sessions.current.get(id);
      if (!session) {
        session = await requestJson<UploadSession>(
          "/api/uploads/multipart/init",
          authToken,
          {
            solicitationId,
            fileName: entry.file.name,
            contentType: entry.file.type || "application/octet-stream",
            fileSize: entry.file.size
          }
        );
        sessions.current.set(id, session);
      }

      const parts = uploadedParts.current.get(id) ?? [];
      const partCount = Math.ceil(entry.file.size / session.partSizeBytes);
      while (parts.length < partCount) {
        if (paused.current.has(id)) return;
        const partNumber = parts.length + 1;
        const start = (partNumber - 1) * session.partSizeBytes;
        const chunk = entry.file.slice(
          start,
          Math.min(start + session.partSizeBytes, entry.file.size)
        );
        let etag: string | undefined;
        for (let attempt = 0; attempt < 5 && !etag; attempt += 1) {
          if (paused.current.has(id)) return;
          try {
            const signed = await requestJson<{ url: string }>(
              "/api/uploads/multipart/sign-part",
              authToken,
              {
                uploadId: session.uploadId,
                partNumber,
                submissionWindowToken: session.submissionWindowToken
              }
            );
            if (paused.current.has(id)) return;
            etag = await putPart(
              signed.url,
              chunk,
              (loaded) => {
                const uploadedBytes =
                  parts.reduce(
                    (total, part) => {
                      const partStart = (part.partNumber - 1) * session!.partSizeBytes;
                      return total + Math.min(session!.partSizeBytes, entry.file.size - partStart);
                    },
                    0
                  ) + loaded;
                updateFile(id, {
                  progress: Math.min(
                    99,
                    Math.floor((uploadedBytes / entry.file.size) * 100)
                  )
                });
              },
              (xhr) => {
                if (xhr) requests.current.set(id, xhr);
                else requests.current.delete(id);
              }
            );
          } catch (error) {
            if (
              error instanceof DOMException &&
              error.name === "AbortError"
            ) {
              return;
            }
            if (attempt === 4) throw error;
            await new Promise((resolve) =>
              window.setTimeout(resolve, 500 * 2 ** attempt)
            );
          }
        }
        if (etag) {
          parts.push({ partNumber, etag });
          uploadedParts.current.set(id, parts);
          const completeBytes = Math.min(
            partNumber * session.partSizeBytes,
            entry.file.size
          );
          updateFile(id, {
            progress: Math.floor((completeBytes / entry.file.size) * 100)
          });
        }
      }

      const result = await requestJson<{ checksumSha256: string }>(
        "/api/uploads/multipart/complete",
        authToken,
        {
          uploadId: session.uploadId,
          submissionWindowToken: session.submissionWindowToken,
          parts,
          checksumSha256: await sha256File(entry.file, session.partSizeBytes)
        }
      );
      if (!result.checksumSha256) throw new Error("File checksum was not confirmed");
      updateFile(id, { status: "complete", progress: 100 });
    } catch (error) {
      if (!paused.current.has(id)) {
        updateFile(id, {
          status: "error",
          error: error instanceof Error ? error.message : "Upload failed"
        });
      }
    } finally {
      active.current.delete(id);
    }
  }

  function pause(id: string) {
    paused.current.add(id);
    requests.current.get(id)?.abort();
    updateFile(id, { status: "paused" });
  }

  return (
    <section aria-labelledby="upload-heading">
      <h2 id="upload-heading">Bid package files</h2>
      <label>
        Add files
        <input
          type="file"
          multiple
          onChange={(event) => addFiles(event.currentTarget.files)}
        />
      </label>
      <ul>
        {files.map((item) => (
          <li key={item.id}>
            <span>{item.file.name}</span>
            <progress
              aria-label={`${item.file.name} upload progress`}
              max={100}
              value={item.progress}
            />
            <span>{item.progress}%</span>
            {item.status === "complete" ? (
              <span>Uploaded</span>
            ) : item.status === "uploading" ? (
              <button type="button" onClick={() => pause(item.id)}>
                Pause
              </button>
            ) : (
              <button type="button" onClick={() => void upload(item.id)}>
                {item.status === "paused" ? "Resume" : "Upload"}
              </button>
            )}
            {item.error && <p role="alert">{item.error}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
