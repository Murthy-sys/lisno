import { readFile } from "node:fs/promises";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { ApiError } from "../middleware/errors.js";

const templateSchema = z.object({
  version: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(160),
  paragraphs: z.array(z.string().trim().min(1).max(8_000)).min(1).max(60)
}).strict();

export type SignoffAgreementTemplate = z.infer<typeof templateSchema>;
export type SignoffAgreementTemplateLoader = () => Promise<SignoffAgreementTemplate>;

export function loadSignoffAgreementTemplate(filePath: string): SignoffAgreementTemplateLoader {
  return async () => {
    try {
      return templateSchema.parse(JSON.parse(await readFile(filePath, "utf8")));
    } catch {
      throw new ApiError(503, "SIGNOFF_AGREEMENT_TEMPLATE_UNAVAILABLE", "The approved agreement template could not be loaded. Try again later.");
    }
  };
}

interface AgreementProjectFields {
  projectId: string;
  projectName?: string;
  clientName?: string;
  location?: string;
  clientAddress?: string;
  designPlanVersion: number;
  designScopeRevision: number | null;
}

type AgreementFont = "body" | "heading" | "devanagari";
type FontRun = { font: AgreementFont; text: string };
type EmbeddedFontDocument = PDFKit.PDFDocument & { _font: { font: { hasGlyphForCodePoint(code: number): boolean } } };

const packagedFonts = {
  body: "Jost-Regular.ttf",
  heading: "Jost-Medium.ttf",
  devanagari: "NotoSansDevanagari-Regular.ttf"
} as const;

export async function renderSignoffAgreementPdf(template: SignoffAgreementTemplate, fields: AgreementProjectFields): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: template.title } });
  const fontEntries = await Promise.all(Object.entries(packagedFonts).map(async ([name, file]) =>
    [name as AgreementFont, await readFile(new URL(`../assets/estimate-proposal/${file}`, import.meta.url))] as const));
  const coverage = new Map<AgreementFont, (code: number) => boolean>();
  for (const [name, buffer] of fontEntries) {
    doc.registerFont(name, buffer).font(name);
    const face = (doc as EmbeddedFontDocument)._font.font;
    coverage.set(name, code => face.hasGlyphForCodePoint(code));
  }

  function shape(text: string, preferred: AgreementFont = "body"): FontRun[] {
    const runs: FontRun[] = [];
    for (const token of text.normalize("NFC").match(/\s+|\S+/gu) ?? []) {
      const supports = (font: AgreementFont) => Array.from(token).every(character =>
        /[ \t\r\n\u200c\u200d]/u.test(character) || coverage.get(font)?.(character.codePointAt(0)!));
      const font = supports(preferred) ? preferred : supports("devanagari") ? "devanagari" : null;
      if (!font) throw new ApiError(503, "SIGNOFF_AGREEMENT_FONT_UNAVAILABLE", "The agreement contains characters the PDF template cannot display.");
      const last = runs.at(-1);
      if (last?.font === font) last.text += token;
      else runs.push({ font, text: token });
    }
    return runs;
  }

  const rows = [
    ["Project", fields.projectName],
    ["Project ID", fields.projectId],
    ["Client", fields.clientName],
    ["Site location", fields.location],
    ["Site address", fields.clientAddress],
    ["Design version", String(fields.designPlanVersion)],
    ["Scope revision", fields.designScopeRevision === null ? undefined : String(fields.designScopeRevision)]
  ];
  const title = shape(template.title, "heading");
  const version = shape(`Agreement template ${template.version}`);
  const details = rows.flatMap(([label, value]) => value?.trim() ? [shape(`${label}: ${value.trim()}`)] : []);
  const paragraphs = template.paragraphs.map(text => shape(text));

  const result = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  function render(runs: FontRun[], fontSize: number, paragraphGap = 0) {
    runs.forEach((run, index) => doc.font(run.font).fontSize(fontSize).text(run.text, {
      continued: index < runs.length - 1, paragraphGap
    }));
  }
  render(title, 19);
  doc.moveDown(0.4);
  render(version, 10);
  doc.moveDown();
  for (const detail of details) render(detail, 10);
  doc.moveDown();
  for (const paragraph of paragraphs) render(paragraph, 11, 9);
  doc.end();
  return result;
}
