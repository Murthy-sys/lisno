import { MATERIAL_WORKBOOK_MAX_ROWS, type MaterialWorkbookIssue } from "../../../../shared/knowledge/materialConfigurationWorkbook";

import { apiClient } from "../../api/client";

const columnGuide = [
  ["Main Basket · Sub Basket · Main Line", "Choose Main Basket, then Sub Basket, then Main Line from the linked lists. Reselect children after changing a parent. Existing direct Main Lines retain a blank Sub Basket."],
  ["operation · description · Brand · Material Type", "A blank new row adds a material. To update an item, edit its original exported row. Enter a description and use existing or new Brand and Material Type names. The same type name can be used in different Material Categories."],
  ["Material Name · Material Category · Material Code · Material Image Reference", "Use an existing or new material and category. New master names are proposed in preview and created only on Apply. The material code is optional. An image reference identifies a file already available on this Main Line."],
  ["Material Unit · Pack Unit · packSize · Pack Quantity · minimumOrderQuantity", "Material Unit measures the contents, such as litre. Pack Unit measures the container, such as drum. Pack Size describes the packaging, Pack Quantity is a positive decimal number of Material Units per pack, such as 12.5, and minimum order quantity gives the fewest whole packs you can order."],
  ["Lead Time Days · stockCheckRequired", "Lead Time Days accepts whole days. Use Yes or No for the stock check."],
  ["verificationBeforeDelivery · Before Delivery Responsible Roles", "Use Yes or No. For Yes, enter at least one configured role, such as Procurement or Project Manager. Separate multiple roles with commas."],
  ["verificationAfterDelivery · After Delivery Responsible Roles", "Apply the same rule to the separate after-delivery check. For No, leave that stage’s role cell blank."],
  ["Material Row ID · Material Specifications · Specification Master", "For additions, leave id and Material Row ID blank; identifiers are generated automatically. Keep hidden saved IDs unchanged for updates. Retain matching workbook-local references when using separate linked specification rows. In Material Specifications, enter the configured field name or key, value, unit and brand or product when applicable. Specification Master shows all applicable published fields, units, allowed choices and whether custom values are allowed. Blank optional Value cells preserve saved values."],
  ["Product Code selector and specification", "The Product Code column selects the existing brand/product. To edit the technical Product Code, enter technical.productCode in Specification and the new code in Value. Keep the selector unchanged."],
  ["Technical Datasheet", "Keep the saved opaque PDF reference in Value. Its cell note shows the filename when available. Upload new PDFs through the material form, then export again; do not enter URLs or file paths."],
  ["Updates", "Leave update cells blank to keep saved values, including existing product details and legacy lead time. Select Material Unit for new or changed Pack Quantity."]
] as const;

function escapeText(value: string) {
  return value.replace(/[&<>]/gu, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]!);
}

export function materialWorkbookReferenceHtml() {
  const columns = columnGuide.map(([name, note]) => "<tr><th scope=\"row\">" + escapeText(name) + "</th><td>" + escapeText(note) + "</td></tr>").join("");
  return [
    "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<title>Lisno Material Configuration workbook guide</title>",
    "<style>body{font:15px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:60rem;padding:0 1rem;background:#f8f6f1;color:#252721}h1,h2{line-height:1.2}table{border-collapse:collapse;width:100%}th,td{border:1px solid #abaea4;padding:.55rem;text-align:left;vertical-align:top}th{width:39%}dt{font-weight:600}dd{margin:0 0 .75rem}code{overflow-wrap:anywhere}tr{break-inside:avoid}@media print{body{margin:0;background:transparent;color:#000}}</style>",
    "<main><h1>Material Configuration workbook guide</h1>",
    "<p>The Main Line workbook applies to the Main Line you opened. The catalogue workbook can cover multiple Main Lines. Keep the template headings and original row references. Import up to " + MATERIAL_WORKBOOK_MAX_ROWS + " expanded material rows at a time, review the preview, then apply the changes.</p>",
    "<h2>Column reference</h2><table><thead><tr><th scope=\"col\">Columns</th><th scope=\"col\">What to enter</th></tr></thead><tbody>" + columns + "</tbody></table>",
    "<h2>Example row</h2><p>In the catalogue, use Main Basket <strong>Interiors</strong>, Sub Basket <strong>Finishes</strong> and Main Line <strong>Paint</strong>. Enter <strong>Exterior paint</strong> as the description, <strong>Example Brand</strong> as the Brand and <strong>Paint</strong> as the Material Type. Set Material Unit to <strong>Litre</strong>, Pack Unit to <strong>Drum</strong>, Pack Quantity to <strong>20</strong>, packSize to <strong>20 L drum</strong>, minimumOrderQuantity to <strong>2</strong> and Lead Time Days to <strong>6</strong>. Use your actual configured names.</p>",
    "<p>Set verificationBeforeDelivery to <strong>Yes</strong> with <strong>Procurement, Project Manager</strong> in Before Delivery Responsible Roles. Set verificationAfterDelivery to <strong>No</strong> and leave After Delivery Responsible Roles blank.</p>",
    "</main></html>"
  ].join("");
}

function downloadReferenceBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadMaterialWorkbookReference() {
  downloadReferenceBlob(new Blob([materialWorkbookReferenceHtml()], { type: "text/html;charset=utf-8" }), "Lisno-material-workbook-guide.html");
}

export async function downloadMaterialWorkbookReferencePdf() {
  const { blob } = await apiClient.getBlob("/procurement/material-configuration/workbook/reference.pdf",
    { showGlobalLoader: false, maxBytes: 2 * 1024 * 1024 });
  if (blob.type !== "application/pdf") throw new Error("The workbook reference could not be downloaded.");
  downloadReferenceBlob(blob, "Lisno-material-workbook-guide.pdf");
}

function csvValue(value: string | number | null | undefined) {
  const text = String(value ?? "");
  const safe = /^[\s]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function downloadMaterialWorkbookErrorReport(issues: readonly MaterialWorkbookIssue[]) {
  const rows = [
    ["Sheet", "Row", "Material row", "Field", "How to correct"],
    ...issues.map(issue => [issue.sheet ?? "Material Configuration", issue.row, issue.materialRow, issue.column, issue.message])
  ];
  const content = "\ufeff" + rows.map(row => row.map(csvValue).join(",")).join("\r\n") + "\r\n";
  downloadReferenceBlob(new Blob([content], { type: "text/csv;charset=utf-8" }), "Lisno-material-workbook-errors.csv");
}
