import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document as WordDocument,
  Footer,
  Header,
  HeadingLevel,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextWrappingType,
  TextRun,
  VerticalPositionRelativeFrom,
  WidthType,
} from "docx";
import {
  documentStatus,
  documentTypeLabel,
  formatDocumentCurrency,
  receiptPaymentSummary,
  type ExportDocument,
  formatDocumentNumber,
} from "@/lib/document-export-data";
import { companyKraPin, visibleDocumentPaymentDetails } from "@/lib/document-payment-details";
import { RECEIPT_WARRANTY_HEADING, resolveDocumentTerms } from "@/lib/document-terms";
import { documentFooterText } from "@/lib/document-footer";
import { parseLetterHtml } from "@/lib/letter-rich-text";

export type ExportFormat = "docx" | "xlsx" | "pdf";

const watermarkPath = path.join(process.cwd(), "public", "veteran-watermark.png");
const getWatermark = () => readFileSync(watermarkPath);
const contactQrPath = path.join(process.cwd(), "public", "letter-contact-qr.png");
const getContactQr = () => readFileSync(contactQrPath);

function documentTitle(document: ExportDocument) {
  return `${documentTypeLabel(document.type)} ${document.number}`;
}

function documentTerms(document: ExportDocument) {
  return resolveDocumentTerms(document)
    .split(/\r?\n/)
    .map((line) => line.replace(/([.!?])\s+[A-Z]$/u, "$1").trimEnd())
    .filter((line) => !/^[A-Z]$/u.test(line.trim()))
    .join("\n");
}

function documentDateSummary(document: ExportDocument) {
  const status = document.type === "QUOTATION" ? "" : `Status: ${documentStatus(document)}    `;
  return `${status}Currency: ${document.currency}    Date: ${document.createdAt.toLocaleDateString("en")}`;
}

function relatedDocumentLines(document: ExportDocument) {
  const lines: string[] = [];
  if (document.sourceDocument) lines.push(`${document.type === "INVOICE" ? "Quotation number" : "Invoice number"}: ${document.sourceDocument.number}`);
  if (document.type === "RECEIPT" && document.sourceDocument?.sourceDocument) lines.push(`Quotation number: ${document.sourceDocument.sourceDocument.number}`);
  if (document.derivedDocuments.length) lines.push(`Installment invoices: ${document.derivedDocuments.map((item) => item.number).join(", ")}`);
  if (document.payments.length) lines.push(`Payments received: ${document.payments.map((payment) => `${formatDocumentCurrency(payment.amount, document.currency)} via ${payment.method.replaceAll("_", " ")} · receipt ${payment.receipt.number}`).join("; ")}`);
  const receiptSummary = receiptPaymentSummary(document);
  if (receiptSummary) lines.push(`${receiptSummary.kind}; remaining invoice balance: ${formatDocumentCurrency(receiptSummary.remaining, document.currency)}`);
  return lines;
}

function companyLogoBytes() {
  try {
    return readFileSync(path.join(process.cwd(), "public", "veteran-document-logo.png"));
  } catch {
    return readFileSync(path.join(process.cwd(), "public", "veteran-brand-icon.png"));
  }
}

function wordCell(value: string, bold = false) {
  return new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: value, bold, size: 18 })] })] });
}

async function createWordDocument(document: ExportDocument) {
  const company = document.company.profile;
  const companyContact = [company?.email, company?.phone].filter((value): value is string => Boolean(value));
  const rows = [
    new TableRow({ tableHeader: true, children: ["Description", "Qty", `Unit price (${document.currency})`, `Discount (${document.currency})`, `Tax (${document.currency})`, "Total", ...(document.type === "RECEIPT" ? ["Warranty"] : [])].map((value) => wordCell(value, true)) }),
    ...document.items.map((item) => new TableRow({ cantSplit: true, children: [
      wordCell(item.description),
      wordCell(formatDocumentNumber(item.quantity)),
      wordCell(formatDocumentCurrency(item.unitPrice, document.currency)),
      wordCell(formatDocumentCurrency(item.discount, document.currency)),
      wordCell(formatDocumentCurrency(item.taxAmount, document.currency)),
      wordCell(formatDocumentCurrency(item.total, document.currency)),
      ...(document.type === "RECEIPT" ? [wordCell(item.warranty ?? "")] : []),
    ] })),
  ];
  const section = [
    new Paragraph({ alignment: AlignmentType.RIGHT, children: [new ImageRun({ type: "png", data: Uint8Array.from(companyLogoBytes()).buffer as ArrayBuffer, transformation: { width: 180, height: 63 } })] }),
    new Paragraph({ text: company?.name ?? "Company details to be confirmed", heading: HeadingLevel.HEADING_2 }),
    ...(company?.address ? [new Paragraph(company.address)] : []),
    ...(companyContact.length ? [new Paragraph(companyContact.join(" · "))] : []),
    ...(company?.taxInformation ? [new Paragraph(`Tax information: ${company.taxInformation}`)] : []),
    new Paragraph({ text: documentTitle(document), heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 100 } }),
    new Paragraph({ text: documentDateSummary(document) }),
    ...(document.type === "QUOTATION" ? [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: [
      new TableCell({ children: [
        new Paragraph({ text: "Bill to", heading: HeadingLevel.HEADING_3 }),
        new Paragraph({ children: [new TextRun({ text: document.customer.name, bold: true })] }),
        ...[document.customer.company, document.customer.address, document.customer.email, document.customer.phone].filter(Boolean).map((value) => new Paragraph(value!)),
      ] }),
      new TableCell({ children: [new Paragraph({ text: `Prepared By: ${document.preparedBy ?? ""}`, alignment: AlignmentType.RIGHT })] }),
    ] })], borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } } })] : [
    new Paragraph({ text: "Bill to", heading: HeadingLevel.HEADING_3, spacing: { before: 240, after: 80 } }),
    new Paragraph({ children: [new TextRun({ text: document.customer.name, bold: true })] }),
    ...(document.customer.company ? [new Paragraph(document.customer.company)] : []),
    ...([document.customer.address, document.customer.email, document.customer.phone].filter(Boolean).map((value) => new Paragraph(value!))),
    ]),
    ...relatedDocumentLines(document).map((line) => new Paragraph(line)),
    ...(document.type === "QUOTATION" ? [
      ...parseLetterHtml(document.quoteBody ?? "").map((paragraph) => new Paragraph({ alignment: ({ left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED })[paragraph.alignment], indent: { left: 240 + (paragraph.indent ?? 0) * 20 }, children: paragraph.runs.map((run) => run.imageData ? new ImageRun({ type: run.imageData.startsWith("data:image/png") ? "png" : run.imageData.startsWith("data:image/gif") ? "gif" : "jpg", data: Buffer.from(run.imageData.split(",")[1], "base64"), transformation: { width: run.imageWidth ?? 300, height: run.imageHeight ?? 150 } }) : new TextRun({ text: run.text, bold: run.bold, italics: run.italic, underline: run.underline ? {} : undefined, font: run.fontFamily, size: run.fontSize ? Math.round(run.fontSize * 2) : undefined, color: run.color?.replace(/^#/, "") })) })),
    ] : []),
    new Paragraph({ text: "Items", heading: HeadingLevel.HEADING_3, spacing: { before: 260, after: 100 } }),
    new Table({
      rows,
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        bottom: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        left: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        right: { style: BorderStyle.SINGLE, size: 5, color: "AEB8B1" },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "D4DAD5" },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "D4DAD5" },
      },
    }),
    new Paragraph({ text: `Subtotal: ${formatDocumentCurrency(document.subtotal, document.currency)}`, alignment: AlignmentType.RIGHT, spacing: { before: 200 } }),
    new Paragraph({ text: `Tax: ${formatDocumentCurrency(document.tax, document.currency)}`, alignment: AlignmentType.RIGHT }),
    new Paragraph({ children: [new TextRun({ text: `Total: ${formatDocumentCurrency(document.total, document.currency)}`, bold: true, size: 26 })], alignment: AlignmentType.RIGHT, spacing: { before: 80, after: 160 } }),
    ...(visibleDocumentPaymentDetails.length ? [new Paragraph({ text: "Payment details", heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 60 } }), ...visibleDocumentPaymentDetails.map((detail) => new Paragraph({ text: `${detail.label}: ${detail.value}`, ...(detail.breakBefore ? { spacing: { before: 160 } } : {}) }))] : []),
    ...(document.type === "RECEIPT" && companyKraPin ? [new Paragraph({ text: `KRA PIN: ${companyKraPin}`, spacing: { before: 160 } })] : []),
    ...(document.payment ? [new Paragraph(`Payment: ${formatDocumentCurrency(document.payment.amount, document.currency)} via ${document.payment.method.replaceAll("_", " ")} on ${document.payment.paidAt.toLocaleDateString("en")}`)] : []),
    new Paragraph({ text: "Terms", heading: HeadingLevel.HEADING_3, spacing: { before: 280 } }),
    ...documentTerms(document).split("\n").map((line) => new Paragraph(line)),
    ...(document.type === "RECEIPT" ? [new Paragraph({ text: RECEIPT_WARRANTY_HEADING, heading: HeadingLevel.HEADING_3, spacing: { before: 180 } })] : []),
    ...(document.company.documents?.footer ? [new Paragraph({ text: document.company.documents.footer, spacing: { before: 300 } })] : []),
  ];

  const documentFooter = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: documentFooterText, size: 16, color: "68716C" })] })] });
  const watermark = getWatermark();
  const watermarkData = Uint8Array.from(watermark);
  const watermarkHeader = new Header({
    children: [new Paragraph({ children: [new ImageRun({
      type: "png",
      data: watermarkData.buffer as ArrayBuffer,
      transformation: { width: 520, height: 186 },
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 1302000 },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 4458000 },
        behindDocument: true,
        allowOverlap: true,
        wrap: { type: TextWrappingType.NONE },
      },
    })] })],
  });
  return Packer.toBuffer(new WordDocument({ sections: [{ headers: { default: watermarkHeader }, footers: { default: documentFooter }, children: section }] }));
}

async function createSpreadsheet(document: ExportDocument) {
  const workbook = new ExcelJS.Workbook();
  const watermarkId = workbook.addImage({ base64: getWatermark().toString("base64"), extension: "png" });
  const logoId = workbook.addImage({ base64: companyLogoBytes().toString("base64"), extension: "png" });
  workbook.creator = document.company.profile?.name ?? "Veteran Power Solutions Limited";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Document", { views: [{ state: "frozen", ySplit: 9 }] });
  sheet.headerFooter.oddFooter = `&C${documentFooterText}     Page &P of &N`;
  sheet.headerFooter.evenFooter = `&C${documentFooterText}     Page &P of &N`;
  sheet.columns = [
    { header: "Description", key: "description", width: 42 },
    { header: "Quantity", key: "quantity", width: 14 },
    { header: `Unit price (${document.currency})`, key: "unitPrice", width: 18 },
    { header: `Discount (${document.currency})`, key: "discount", width: 16 },
    { header: "Tax rate (%)", key: "taxRate", width: 15 },
    { header: `Tax amount (${document.currency})`, key: "taxAmount", width: 18 },
    { header: `Line total (${document.currency})`, key: "total", width: 18 },
  ];
  sheet.mergeCells("A1:E1");
  sheet.getCell("A1").value = document.company.profile?.name ?? "Company details to be confirmed";
  sheet.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF202A27" } };
  sheet.mergeCells("A2:E2");
  sheet.getCell("A2").value = documentTitle(document);
  sheet.getCell("A2").font = { bold: true, size: 14 };
  sheet.addImage(logoId, "F1:G3");
  sheet.addRow(document.type === "QUOTATION"
    ? ["Date", document.createdAt, "Currency", document.currency]
    : ["Status", documentStatus(document), "Date", document.createdAt, "Currency", document.currency]);
  sheet.addRow(["Customer", document.customer.name, "Company", document.customer.company ?? ""]);
  sheet.addRow(["Email", document.customer.email ?? "", "Phone", document.customer.phone ?? ""]);
  sheet.addRow(["Address", document.customer.address ?? ""]);
  if (document.company.profile?.taxInformation) sheet.addRow(["Company tax information", document.company.profile.taxInformation]);
  relatedDocumentLines(document).forEach((line) => sheet.addRow(["Related document", line]));
  sheet.addRow([]);
  const headerRow = sheet.addRow(sheet.columns.map((column) => column.header));
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF24433A" } };
  const cellGrid = {
    top: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    bottom: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    left: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
    right: { style: "thin" as const, color: { argb: "FFB9C3BC" } },
  };
  headerRow.eachCell({ includeEmpty: true }, (cell) => { cell.border = cellGrid; });
  for (const item of document.items) {
    const row = sheet.addRow({ description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, discount: item.discount, taxRate: item.taxRate, taxAmount: item.taxAmount, total: item.total });
    row.eachCell({ includeEmpty: true }, (cell) => { cell.border = cellGrid; });
  }
  sheet.addRow([]);
  sheet.addRow([`Subtotal (${document.currency})`, document.subtotal]);
  sheet.addRow([`Tax (${document.currency})`, document.tax]);
  sheet.addRow([`Total (${document.currency})`, document.total]);
  sheet.addRow([]);
  if (visibleDocumentPaymentDetails.length) {
    const paymentHeader = sheet.addRow(["Payment details"]);
    paymentHeader.font = { bold: true };
    visibleDocumentPaymentDetails.forEach((detail) => {
      if (detail.breakBefore) sheet.addRow([]);
      sheet.addRow([detail.label, detail.value]);
    });
  }
  if (document.type === "RECEIPT" && companyKraPin) {
    sheet.addRow([]);
    sheet.addRow(["KRA PIN", companyKraPin]);
  }
  sheet.addRow([]);
  sheet.addRow(["Terms", documentTerms(document)]);
  if (sheet.lastRow) sheet.lastRow.alignment = { wrapText: true, vertical: "top" };
  if (document.type === "RECEIPT") sheet.addRow([RECEIPT_WARRANTY_HEADING]);
  for (const row of sheet.getRows(1, sheet.rowCount) ?? []) {
    for (let column = 2; column <= 7; column += 1) row.getCell(column).numFmt = "#,##0.00;[Red]-#,##0.00";
  }
  sheet.getColumn(4).numFmt = "0.##";
  sheet.getColumn(5).numFmt = "0.##";
  const finalRow = sheet.lastRow;
  if (finalRow) finalRow.font = { bold: true, size: 12 };
  sheet.addImage(watermarkId, `A6:G${Math.min(Math.max(sheet.rowCount, 16), 23)}`);
  const output = await workbook.xlsx.writeBuffer();
  return Buffer.from(output);
}

async function createPdf(document: ExportDocument) {
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 125, left: 48, right: 48 }, bufferPages: true, info: { Title: documentTitle(document), Author: document.company.profile?.name ?? "Veteran Power Solutions Limited" } });
    const watermark = getWatermark();
    const contactQr = getContactQr();
    const drawWatermark = () => {
      pdf.save().opacity(1).image(watermark, 66, 338, { fit: [463, 166], align: "center", valign: "center" }).restore();
    };
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    drawWatermark();

    const left = 48;
    const right = 547;
    // Leave a small clearance above the footer while using 95% of the
    // continuation page's usable header-to-footer area.
    const pageBottom = 92 + (736 - 92) * 0.95;
    const drawContinuationHeader = () => {
      pdf.image(companyLogoBytes(), 397, 34, { fit: [150, 54], align: "center", valign: "center" });
      pdf.fillColor("#24433a").font("Helvetica-Bold").fontSize(11).text(document.company.profile?.name ?? "Company details to be confirmed", left, 43);
      pdf.fillColor("#68716c").font("Helvetica").fontSize(9).text(`${documentTitle(document)} · continued`, left, 60);
      pdf.y = 92;
    };
    pdf.on("pageAdded", () => {
      drawWatermark();
      pdf.y = 92;
    });
    const ensureSpace = (height: number) => { if (pdf.y + height > pageBottom) pdf.addPage(); };
    pdf.fillColor("#24433a").font("Helvetica-Bold").fontSize(17).text(document.company.profile?.name ?? "Company details to be confirmed", left);
    pdf.fillColor("#68716c").font("Helvetica").fontSize(9);
    if (document.company.profile?.address) pdf.text(document.company.profile.address);
    const contact = [document.company.profile?.email, document.company.profile?.phone].filter(Boolean).join(" · ");
    if (contact) pdf.text(contact);
    if (document.company.profile?.taxInformation) pdf.text(`Tax information: ${document.company.profile.taxInformation}`);
    pdf.image(companyLogoBytes(), 367, 38, { fit: [180, 65], align: "center", valign: "center" });
    pdf.moveDown(1.6).fillColor("#202a27").font("Helvetica-Bold").fontSize(17).text(documentTitle(document));
    pdf.moveDown(0.5).font("Helvetica").fontSize(10).fillColor("#68716c").text(documentDateSummary(document));
    pdf.moveDown(1.4);
    const customerTop = pdf.y;
    pdf.fillColor("#202a27").font("Helvetica-Bold").fontSize(11).text("Bill to", left, customerTop, { width: document.type === "QUOTATION" ? (right - left) * 0.58 : right - left });
    pdf.font("Helvetica-Bold").fontSize(10).text(document.customer.name);
    if (document.customer.company) pdf.font("Helvetica").text(document.customer.company);
    for (const detail of [document.customer.address, document.customer.email, document.customer.phone]) if (detail) pdf.text(detail);
    if (document.type === "QUOTATION") {
      const customerBottom = pdf.y;
      pdf.font("Helvetica-Bold").fontSize(10).text(`Prepared By: ${document.preparedBy ?? ""}`, left + (right - left) * 0.6, customerTop, { width: (right - left) * 0.4, align: "right" });
      pdf.y = Math.max(customerBottom, pdf.y);
      pdf.x = left;
    }
    relatedDocumentLines(document).forEach((line) => pdf.text(line));
    pdf.moveDown(1.2);
    if (document.type === "QUOTATION") {
      for (const paragraph of parseLetterHtml(document.quoteBody ?? "")) {
        const runs = paragraph.runs.map((run) => ({ ...run, text: run.text.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, " ").replace(/\s+/g, " ") })).filter((run) => run.imageData || run.text.length);
        let started = false;
        const indent = paragraph.indent ?? 0;
        for (const [index, run] of runs.entries()) {
          if (run.imageData) {
            try { pdf.image(Buffer.from(run.imageData.split(",")[1], "base64"), left + indent, pdf.y, { fit: [300, 180] }); pdf.moveDown(3); } catch { /* Unsupported image format */ }
            started = false;
          } else {
            const family = /times|georgia|cambria/i.test(run.fontFamily ?? "") ? "Times" : "Helvetica";
            const font = family === "Times" ? (run.bold ? run.italic ? "Times-BoldItalic" : "Times-Bold" : run.italic ? "Times-Italic" : "Times-Roman") : (run.bold ? run.italic ? "Helvetica-BoldOblique" : "Helvetica-Bold" : run.italic ? "Helvetica-Oblique" : "Helvetica");
            pdf.font(font).fontSize(run.fontSize ?? 10).fillColor(run.color ?? "#202a27");
            const options = { width: right - left - indent, align: paragraph.alignment, underline: run.underline, continued: index < runs.length - 1 && !runs[index + 1].imageData };
            if (started) pdf.text(run.text, options);
            else pdf.text(run.text, left + indent, pdf.y, options);
            started = options.continued;
          }
        }
        pdf.moveDown(0.3);
      }
      pdf.moveDown(0.8);
    }

    const tableWidth = right - left;
    const columns = [
      { title: "DESCRIPTION", x: left, width: document.type === "RECEIPT" ? 135 : 180, align: "left" as const },
      { title: "QTY", x: document.type === "RECEIPT" ? 183 : 228, width: 40, align: "right" as const },
      { title: `UNIT (${document.currency})`, x: document.type === "RECEIPT" ? 223 : 268, width: document.type === "RECEIPT" ? 65 : 75, align: "right" as const },
      { title: "DISCOUNT", x: document.type === "RECEIPT" ? 288 : 343, width: document.type === "RECEIPT" ? 60 : 70, align: "right" as const },
      { title: "TAX", x: document.type === "RECEIPT" ? 348 : 413, width: document.type === "RECEIPT" ? 50 : 65, align: "right" as const },
      { title: "TOTAL", x: document.type === "RECEIPT" ? 398 : 478, width: document.type === "RECEIPT" ? 65 : right - 478, align: "right" as const },
      ...(document.type === "RECEIPT" ? [{ title: "WARRANTY", x: 463, width: right - 463, align: "left" as const }] : []),
    ];
    const columnEdges = [left, ...columns.slice(1).map((column) => column.x), right];
    const drawGrid = (y: number, height: number) => {
      pdf.save().lineWidth(0.6).strokeColor("#b9c3bc").rect(left, y, tableWidth, height).stroke();
      for (const edge of columnEdges.slice(1, -1)) pdf.moveTo(edge, y).lineTo(edge, y + height).stroke();
      pdf.restore();
    };
    const headerHeight = 26;
    const drawHeader = () => {
      const y = pdf.y;
      pdf.save().fillColor("#24433a").rect(left, y, tableWidth, headerHeight).fill();
      pdf.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7);
      for (const column of columns) pdf.text(column.title, column.x + 5, y + 8, { width: column.width - 10, align: column.align, lineBreak: false, ellipsis: true });
      drawGrid(y, headerHeight);
      pdf.restore();
      pdf.y = y + headerHeight;
    };
    drawHeader();
    for (let index = 0; index < document.items.length; index += 1) {
      const item = document.items[index];
      pdf.font("Helvetica").fontSize(9);
      const descriptionHeight = pdf.heightOfString(item.description, { width: columns[0].width - 12 });
      const warrantyHeight = document.type === "RECEIPT" ? pdf.heightOfString(item.warranty ?? "", { width: Math.max(14, columns[6].width - 10) }) : 0;
      const rowHeight = Math.max(28, descriptionHeight + 12, warrantyHeight + 12);
      if (pdf.y + rowHeight > pageBottom) {
        pdf.addPage();
        drawHeader();
      }
      const y = pdf.y;
      pdf.font("Helvetica").fontSize(9).fillColor("#202a27");
      const values = [
        item.description,
        formatDocumentNumber(item.quantity),
        formatDocumentNumber(item.unitPrice),
        formatDocumentNumber(item.discount),
        formatDocumentNumber(item.taxAmount),
        formatDocumentNumber(item.total),
        ...(document.type === "RECEIPT" ? [item.warranty ?? ""] : []),
      ];
      columns.forEach((column, columnIndex) => pdf.text(values[columnIndex], column.x + 5, y + 6, { width: column.width - 10, align: column.align }));
      drawGrid(y, rowHeight);
      pdf.y = y + rowHeight;
    }

    ensureSpace(145);
    pdf.moveDown(0.5).font("Helvetica").fontSize(10).fillColor("#68716c");
    const totalsTop = pdf.y;
    pdf.text(`Subtotal (${document.currency}): ${formatDocumentNumber(document.subtotal)}`, left, totalsTop, { width: right - left, align: "right" });
    pdf.text(`Tax (${document.currency}): ${formatDocumentNumber(document.tax)}`, left, totalsTop + 16, { width: right - left, align: "right" });
    pdf.font("Helvetica-Bold").fontSize(14).fillColor("#202a27").text(`Total (${document.currency}): ${formatDocumentNumber(document.total)}`, left, totalsTop + 34, { width: right - left, align: "right" });
    pdf.y = totalsTop + 62;
    if (visibleDocumentPaymentDetails.length) {
      pdf.font("Helvetica-Bold").fontSize(10).fillColor("#24433a").text("Payment details", left);
      pdf.font("Helvetica").fontSize(9).fillColor("#68716c");
      for (const detail of visibleDocumentPaymentDetails) {
        if (detail.breakBefore) pdf.moveDown(0.6);
        pdf.text(`${detail.label}: ${detail.value}`, left);
      }
    }
    if (document.type === "RECEIPT" && companyKraPin) pdf.moveDown(0.6).font("Helvetica").fontSize(9).fillColor("#68716c").text(`KRA PIN: ${companyKraPin}`, left);
    pdf.moveDown(0.8);
    if (document.payment) pdf.font("Helvetica").fontSize(9).fillColor("#68716c").text(`Payment: ${formatDocumentCurrency(document.payment.amount, document.currency)} via ${document.payment.method.replaceAll("_", " ")} on ${document.payment.paidAt.toLocaleDateString("en")}`);
    pdf.moveDown().font("Helvetica-Bold").text("Terms").font("Helvetica").text(documentTerms(document));
    if (document.type === "RECEIPT") pdf.moveDown(0.7).font("Helvetica-Bold").text(RECEIPT_WARRANTY_HEADING).font("Helvetica");
    if (document.company.documents?.footer) pdf.moveDown().text(document.company.documents.footer);
    const pages = pdf.bufferedPageRange();
    for (let index = 0; index < pages.count; index += 1) {
      pdf.switchToPage(index);
      if (index > 0) drawContinuationHeader();
      const bottomMargin = pdf.page.margins.bottom;
      const currentY = pdf.y;
      pdf.page.margins.bottom = 0;
      pdf.save().strokeColor("#e4e8e4").lineWidth(0.6).moveTo(left, 736).lineTo(right, 736).stroke().restore();
      pdf.image(contactQr, left, 743, { fit: [38, 38] });
      pdf.fillColor("#68716c").font("Helvetica").fontSize(8).text("Scan to contact us", left + 46, 756, { width: 160, lineBreak: false });
      pdf.fontSize(7).text(documentFooterText, left, 785, { width: right - left, align: "center", lineBreak: false });
      pdf.fontSize(8).text(`Page ${index + 1} of ${pages.count}`, left, 803, { width: right - left, align: "center", lineBreak: false });
      pdf.page.margins.bottom = bottomMargin;
      pdf.y = currentY;
    }
    pdf.end();
  });
}

export async function buildDocumentExport(document: ExportDocument, format: ExportFormat) {
  if (format === "docx") return createWordDocument(document);
  if (format === "xlsx") return createSpreadsheet(document);
  return createPdf(document);
}
