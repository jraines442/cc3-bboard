import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export function normalizeWhitespace(text) {
  return text.replace(/\s+/g, " ").trim();
}

export async function extractDocumentText(filePath, filename) {
  const extension = filename.split(".").at(-1)?.toLocaleLowerCase();
  let text;

  if (extension === "txt") {
    text = await readFile(filePath, "utf8");
  } else if (extension === "docx") {
    const result = await mammoth.extractRawText({ path: filePath });
    text = result.value;
  } else if (extension === "pdf") {
    const parser = new PDFParse({ data: await readFile(filePath) });
    try {
      const result = await parser.getText();
      text = result.text;
    } finally {
      await parser.destroy();
    }
  } else {
    throw new Error(`Unsupported document type: .${extension ?? ""}`);
  }

  return normalizeWhitespace(text);
}
