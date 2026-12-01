import { jsPDF } from "jspdf";
import { BookingInvoice } from "../types";
import { formatZar } from "./currency";

export interface InvoicePdfFallbackInfo {
  businessName?: string;
  businessEmail?: string;
  businessPhone?: string;
  businessAddress?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  serviceName?: string;
}

function formatStatusLabel(status: BookingInvoice["status"]): string {
  switch (status) {
    case "paid":
      return "PAID";
    case "payment_submitted":
      return "PAYMENT SUBMITTED – AWAITING VERIFICATION";
    case "additional_proof_requested":
      return "ADDITIONAL PROOF REQUESTED";
    case "arrangement_approved":
      return "PAYMENT ARRANGEMENT APPROVED";
    case "overdue":
      return "OVERDUE";
    case "void":
      return "VOID / CANCELLED";
    default:
      return "UNPAID";
  }
}

export function downloadInvoicePdf(
  invoice: BookingInvoice,
  fallback?: InvoicePdfFallbackInfo
): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  // Top dark accent bar
  doc.setFillColor(26, 24, 48);
  doc.rect(0, 0, pageWidth, 86, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("URBANDASH", margin, 38);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(200, 200, 220);
  doc.text("Direct Business-to-Customer Service Invoice", margin, 56);

  // Invoice # & Status on right
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(`#${invoice.invoiceNumber || "INV"}`, pageWidth - margin, 36, { align: "right" });

  doc.setFontSize(8.5);
  const statusLabel = formatStatusLabel(invoice.status);
  doc.setTextColor(
    invoice.status === "paid"
      ? 110
      : invoice.status === "void" || invoice.status === "overdue"
      ? 255
      : 220,
    invoice.status === "paid" ? 231 : invoice.status === "overdue" ? 160 : 225,
    invoice.status === "paid" ? 183 : 240
  );
  doc.text(statusLabel, pageWidth - margin, 54, { align: "right" });

  y = 112;

  // Dates & reference strip
  doc.setTextColor(26, 24, 48);
  doc.setFillColor(246, 247, 251);
  doc.roundedRect(margin, y, contentWidth, 46, 6, 6, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 102, 122);
  doc.text("ISSUED DATE", margin + 12, y + 16);
  doc.text("DUE DATE", margin + 140, y + 16);
  doc.text("PAYMENT REFERENCE", margin + 265, y + 16);
  doc.text("BOOKING ID", margin + 410, y + 16);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(26, 24, 48);
  const issuedDateStr = invoice.createdAt
    ? new Date(invoice.createdAt).toLocaleDateString()
    : new Date().toLocaleDateString();
  const dueDateStr = invoice.dueDate
    ? new Date(invoice.dueDate).toLocaleDateString()
    : "Upon Receipt";
  doc.text(issuedDateStr, margin + 12, y + 33);
  doc.text(dueDateStr, margin + 140, y + 33);
  doc.text(String(invoice.paymentReference || invoice.invoiceNumber || "-"), margin + 265, y + 33);
  doc.text(String(invoice.bookingId || "-").slice(0, 18), margin + 410, y + 33);

  y += 66;

  // From (Business) & Bill To (Customer)
  const colW = (contentWidth - 20) / 2;
  const bizName = invoice.providerName || fallback?.businessName || "Service Business";
  const bizEmail = invoice.providerEmail || fallback?.businessEmail || "";
  const bizPhone = invoice.providerPhone || fallback?.businessPhone || "";
  const bizAddr = invoice.providerAddress || fallback?.businessAddress || "";

  const custName = invoice.clientName || fallback?.clientName || "Customer";
  const custEmail = invoice.clientEmail || fallback?.clientEmail || "";
  const custPhone = invoice.clientPhone || fallback?.clientPhone || "";
  const custAddr = invoice.clientAddress || fallback?.clientAddress || "";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(110, 112, 130);
  doc.text("FROM (SERVICE BUSINESS)", margin, y);
  doc.text("BILL TO (CUSTOMER)", margin + colW + 20, y);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(26, 24, 48);
  doc.text(bizName, margin, y);
  doc.text(custName, margin + colW + 20, y);

  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(70, 72, 90);
  const bizLines = [bizPhone, bizEmail, bizAddr].filter(Boolean).flatMap((l) => doc.splitTextToSize(l, colW));
  const custLines = [custPhone, custEmail, custAddr].filter(Boolean).flatMap((l) => doc.splitTextToSize(l, colW));
  const maxPartyLines = Math.max(bizLines.length, custLines.length, 1);

  for (let i = 0; i < maxPartyLines; i++) {
    if (bizLines[i]) doc.text(String(bizLines[i]), margin, y);
    if (custLines[i]) doc.text(String(custLines[i]), margin + colW + 20, y);
    y += 13;
  }

  y += 12;

  // Service Summary
  const serviceTitle = invoice.serviceName || fallback?.serviceName || "Service Work";
  const serviceDesc = invoice.serviceDescription || invoice.serviceChargeLabel || serviceTitle;
  doc.setFillColor(249, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 34, 5, 5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 102, 122);
  doc.text("SERVICE:", margin + 12, y + 14);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(26, 24, 48);
  doc.text(String(serviceDesc).slice(0, 85), margin + 68, y + 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 102, 122);
  doc.text(`Category / Job Ref: ${serviceTitle}`, margin + 12, y + 27);

  y += 50;

  // Line Items Table Header
  ensureSpace(90);
  doc.setFillColor(26, 24, 48);
  doc.rect(margin, y, contentWidth, 24, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text("DESCRIPTION", margin + 10, y + 15);
  doc.text("QTY", margin + 320, y + 15, { align: "right" });
  doc.text("UNIT PRICE", margin + 405, y + 15, { align: "right" });
  doc.text("AMOUNT", pageWidth - margin - 10, y + 15, { align: "right" });
  y += 24;

  const rows: Array<{ desc: string; qty: string; unit: string; amt: string }> = [];
  if (invoice.laborTotal > 0 || invoice.pricingMode === "hourly" || invoice.pricingMode === "flat") {
    const label =
      invoice.pricingMode === "flat"
        ? invoice.serviceChargeLabel || `${serviceTitle} (Service Fee)`
        : `${serviceTitle} (${invoice.hoursWorked || 1} hr${(invoice.hoursWorked || 1) === 1 ? "" : "s"})`;
    rows.push({
      desc: label,
      qty: invoice.pricingMode === "flat" ? "1" : String(invoice.hoursWorked || 1),
      unit: formatZar(invoice.hourlyRate || 0),
      amt: formatZar(invoice.laborTotal || 0)
    });
  }
  for (const item of invoice.items || []) {
    rows.push({
      desc: item.description || "Item",
      qty: String(item.quantity ?? 1),
      unit: formatZar(item.unitPrice || 0),
      amt: formatZar(item.amount || 0)
    });
  }

  rows.forEach((row, idx) => {
    ensureSpace(28);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 249, 252);
      doc.rect(margin, y, contentWidth, 22, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(26, 24, 48);
    doc.text(String(row.desc).slice(0, 56), margin + 10, y + 15);
    doc.text(row.qty, margin + 320, y + 15, { align: "right" });
    doc.text(row.unit, margin + 405, y + 15, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(row.amt, pageWidth - margin - 10, y + 15, { align: "right" });
    y += 22;
  });

  y += 14;
  ensureSpace(75);

  // Totals Box
  const totalsX = pageWidth - margin - 210;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(90, 92, 110);
  doc.text("Subtotal", totalsX, y);
  doc.setTextColor(26, 24, 48);
  doc.text(formatZar(invoice.subtotal || 0), pageWidth - margin - 10, y, { align: "right" });
  y += 16;

  doc.setTextColor(90, 92, 110);
  const taxPctLabel = typeof invoice.taxRate === "number" ? `${invoice.taxRate}%` : "";
  doc.text(`Tax / VAT ${taxPctLabel}`.trim(), totalsX, y);
  doc.setTextColor(26, 24, 48);
  doc.text(formatZar(invoice.tax || 0), pageWidth - margin - 10, y, { align: "right" });
  y += 12;

  doc.setDrawColor(220, 222, 232);
  doc.line(totalsX, y, pageWidth - margin, y);
  y += 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(26, 24, 48);
  doc.text("Total Due", totalsX, y);
  doc.text(formatZar(invoice.total || 0), pageWidth - margin - 10, y, { align: "right" });
  y += 26;

  // Direct Business Banking Details Box
  const bank = invoice.bankingSnapshot;
  if (bank) {
    ensureSpace(128);
    doc.setFillColor(240, 249, 246);
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(margin, y, contentWidth, 108, 6, 6, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(6, 95, 70);
    doc.text("DIRECT BUSINESS BANKING DETAILS (PAY BUSINESS DIRECTLY)", margin + 12, y + 18);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 48);
    const accNumDisplay = bank.accountNumber || bank.accountNumberMasked || "Not provided";
    doc.text(`Account Holder: ${bank.accountHolderName}`, margin + 12, y + 36);
    doc.text(`Bank Name: ${bank.bankName}`, margin + 270, y + 36);
    doc.text(`Account Number: ${accNumDisplay}`, margin + 12, y + 52);
    doc.text(`Account Type: ${bank.accountType}`, margin + 270, y + 52);
    doc.text(`Branch Code: ${bank.branchCode}`, margin + 12, y + 68);
    doc.setFont("helvetica", "bold");
    doc.text(`Payment Reference: ${invoice.paymentReference || invoice.invoiceNumber}`, margin + 270, y + 68);

    if (bank.paymentInstructions) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      const instr = doc.splitTextToSize(`Instructions: ${bank.paymentInstructions}`, contentWidth - 24);
      doc.text(instr.slice(0, 2), margin + 12, y + 86);
    }

    y += 122;
  }

  // Arrangement or Verification Status Box
  if (invoice.paymentArrangement?.status === "approved") {
    ensureSpace(64);
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(59, 130, 246);
    doc.roundedRect(margin, y, contentWidth, 48, 5, 5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 64, 175);
    doc.text("APPROVED PAYMENT ARRANGEMENT", margin + 12, y + 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const arrAmount =
      typeof invoice.paymentArrangement.agreedAmount === "number"
        ? ` | Amount: ${formatZar(invoice.paymentArrangement.agreedAmount)}`
        : "";
    doc.text(
      `Agreed Date: ${invoice.paymentArrangement.agreedDate || "Agreed"}${arrAmount}${
        invoice.paymentArrangement.terms ? ` | Notes: ${invoice.paymentArrangement.terms.slice(0, 70)}` : ""
      }`,
      margin + 12,
      y + 33
    );
    y += 60;
  }

  if (invoice.notes) {
    ensureSpace(48);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 102, 122);
    doc.text("NOTES & INSTRUCTIONS", margin, y);
    y += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(50, 52, 70);
    const noteLines = doc.splitTextToSize(invoice.notes, contentWidth);
    doc.text(noteLines.slice(0, 4), margin, y);
    y += noteLines.slice(0, 4).length * 12 + 10;
  }

  if (invoice.voidReason) {
    ensureSpace(36);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(185, 28, 28);
    doc.text(`VOID REASON: ${invoice.voidReason}`, margin, y);
    y += 16;
  }

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(140, 142, 158);
  doc.text(
    "UrbanDash facilitates direct invoicing between service businesses and customers. Customers pay businesses directly.",
    margin,
    pageHeight - 28
  );

  doc.save(`UrbanDash-Invoice-${invoice.invoiceNumber || "document"}.pdf`);
}
