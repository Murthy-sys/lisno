import PDFDocument from "pdfkit";

export function materialWorkbookReferencePdf(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4", margins: { top: 54, right: 55, bottom: 50, left: 55 },
      info: { Title: "Lisno Material Configuration workbook reference", Author: "Lisno" }
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);

    const heading = (title: string) => {
      doc.moveDown(0.65).font("Helvetica-Bold").fontSize(13).fillColor("#292b25").text(title);
      doc.moveDown(0.25);
    };
    const paragraph = (content: string) => {
      doc.font("Helvetica").fontSize(10.5).fillColor("#353931").text(content, { lineGap: 2, paragraphGap: 6 });
    };
    const pageTitle = (title: string, subtitle: string) => {
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#545d48").text("LISNO  /  PROCUREMENT");
      doc.moveDown(0.6).fontSize(25).fillColor("#252721").text(title);
      doc.moveDown(0.45).font("Helvetica").fontSize(11).fillColor("#545d48").text(subtitle);
      doc.moveDown(0.3);
    };

    pageTitle("Material workbook guide", "Choose a workbook, enter material information and preview the changes.");
    heading("Inside a Main Line");
    paragraph("Open the Main Line in Material Configuration. Download a template for additions, or export saved items to update them. The selected Main Line supplies the destination. Keep the hidden workbook metadata and edit the original exported row for updates.");
    paragraph("Example: In the Paint Main Line, enter Exterior paint, Example Brand, Paints & Coatings and Exterior Paint in the description, Brand, Material Category and Material Type cells. Use existing names or enter new ones.");
    heading("Across the catalogue");
    paragraph("Use the workbook tools above the Main Baskets. Each row includes the Main Basket, Sub Basket and Main Line names. Leave Sub Basket blank for a Main Line directly under its Main Basket.");
    paragraph("Example: Use Interiors / Finishes / Paint for an exterior paint row, and Interiors / Joinery / Cabinet for a plywood row. Check the saved hierarchy if preview cannot match a name.");
    heading("Master names and units");
    paragraph("Enter Material Category before Material Type. A type name is matched within its category. New categories, types, material names, brands and units appear in preview and are created on Apply. New types do not inherit specifications from same-named types in other categories.");
    paragraph("Material Unit measures the contents, such as square feet. Pack Unit names the container, such as Box. In Pack Quantity, enter the numeric amount in one pack, for example 16. Select its Material Unit; no unit conversion is applied. Use a whole number for order quantities in packs and Lead Time Days.");
    heading("Before and after delivery");
    paragraph("Set each verification stage independently to Yes or No. For Yes, list its responsible roles separated by commas, for example Procurement, Project Manager. Leave the role cell blank for No. Supported roles are Designer, Procurement, Project Manager and Super Admin.");
    heading("Add or update");
    paragraph("For an addition, fill a new row and leave id and Material Row ID blank; identifiers are generated automatically. For an update, retain the exported row and hidden columns. Keep the headings. Blank update cells preserve saved data.");

    doc.addPage();
    pageTitle("Technical specifications", "Link technical rows to their material, then check the server preview.");
    heading("Link a technical row");
    paragraph("When using the separate Material Specifications sheet, retain matching workbook-local references such as M-001 on the material and its specification rows. Ordinary additions with main-sheet technical fields need no manually entered ID. In Material Specifications, use the matching reference, the published specification label or key, the value and its unit when applicable. A Material Row ID is a workbook reference that stays with the workbook.");
    paragraph("Example: M-001, Thickness, 16, mm. Leave Brand and Product Code blank for a material-level specification.");
    heading("Brand and product details");
    paragraph("For a brand-scoped field, enter its Brand and, if supplied, the matching Product Code. Example: M-001, Finish, Satin, blank Unit, Example Brand, SKU-10. Existing saved brand product details are retained.");
    paragraph("Use JSON notation for multiple choices, such as [\"Matte\",\"Satin\"]. Enter dates as YYYY-MM-DD. Use Yes or No for Boolean fields. For files use an authorized reference to a file already uploaded in Lisno.");
    heading("Specification Master");
    paragraph("Use this sheet to check the eligible type, published field name, scope, format, choices, units and requirement status. Catalogue changes are made through Material Configuration. The server validates each submitted value against the applicable definition.");
    heading("Older files and clearing values");
    paragraph("Earlier supported workbooks and legacy Specification JSON and Brand Products cells can still be used. Remove or reconcile duplicate values entered in different representations if they conflict. Each technical field can appear once per material or brand on the technical sheet.");
    heading("Review, correct and apply");
    paragraph("Preview first. Review destinations, brands and changes. Download the error report for sheet, row and field details if needed, then correct the workbook and preview again. Import up to 100 material rows after brand expansion and 5,000 technical rows. Split large imports into multiple workbooks.");
    paragraph("Apply saves the reviewed changes together. If the catalogue or saved material version changed, download a fresh export and preview again. When retrying after a connection failure, keep the existing review open and retry Apply to reuse its receipt.");
    doc.end();
  });
}
