import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesAlert } from "../src/alert-rules.js";
import { extractDocumentText } from "../src/document-extraction.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function makePdf(text) {
  const stream = `BT /F1 18 Tf 50 700 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

test("uploaded PDF text containing an excluded keyword prevents an alert match", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "alert-pdf-"));
  const pdfPath = path.join(directory, "copier-rfp.pdf");
  try {
    await writeFile(pdfPath, makePdf("copier toner"));
    const extractedText = await extractDocumentText(pdfPath, "copier-rfp.pdf");
    assert.match(extractedText.toLowerCase(), /copier toner/);

    assert.equal(
      matchesAlert(
        {
          commodityCodes: ["60000"],
          includeKeywords: [],
          excludeKeywords: ["toner"],
        },
        {
          title: "Office copier services",
          scope: "Maintenance contract",
          extractedText,
          commodityCodes: ["60000"],
          estimatedBudget: 42000,
        },
      ),
      false,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("keyword and budget rules can match bids without commodity code overlap", () => {
  assert.equal(
    matchesAlert(
      {
        commodityCodes: ["60000"],
        includeKeywords: ["roof repair"],
        excludeKeywords: ["asbestos"],
        minBudget: 10000,
        maxBudget: 250000,
      },
      {
        title: "Roof repair project",
        scope: "",
        extractedText: "",
        commodityCodes: ["91000"],
        estimatedBudget: 180000,
      },
    ),
    true,
  );
});

test("missing budgets do not satisfy a configured budget bound", () => {
  assert.equal(
    matchesAlert(
      { commodityCodes: ["60000"], minBudget: 1 },
      { title: "Office supplies", commodityCodes: ["60000"], estimatedBudget: null },
    ),
    false,
  );
});

test("budget bounds are inclusive and excluded words in the title or scope reject a match", () => {
  const preference = {
    commodityCodes: ["60000"],
    excludeKeywords: ["toner"],
    minBudget: 10000,
    maxBudget: 25000,
  };
  const baseBid = {
    title: "Office supplies",
    scope: "Delivery of paper",
    commodityCodes: ["60000"],
    estimatedBudget: 10000,
  };
  assert.equal(matchesAlert(preference, baseBid), true);
  assert.equal(
    matchesAlert(preference, { ...baseBid, estimatedBudget: 25000 }),
    true,
  );
  assert.equal(
    matchesAlert(preference, { ...baseBid, scope: "Includes toner supplies" }),
    false,
  );
});
