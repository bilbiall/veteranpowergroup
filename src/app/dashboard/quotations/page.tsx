import { documentList } from "@/lib/document-list";
import DocumentListControls from "@/components/document-list-controls";
import { prisma } from "@/lib/prisma";
import { requireSectionAccess } from "@/lib/prototype-auth";
import { formatDocumentCurrency } from "@/lib/document-export-data";
import { deleteDocumentRecord } from "@/app/dashboard/actions";
import QuotationForm from "./quotation-form";
import Link from "next/link";
import DocumentBulkDeleteToolbar from "@/components/document-bulk-delete-toolbar";

export default async function QuotationsPage({ searchParams }: PageProps<"/dashboard/quotations">) {
  const params = await searchParams;
  const session = await requireSectionAccess("quotations");
  const [staff, customers, quotations, documentSettings] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } }),
    prisma.customer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, company: true } }),
    prisma.document.findMany({ where: { type: "QUOTATION" }, orderBy: { createdAt: "desc" }, include: { customer: { select: { name: true, company: true } }, _count: { select: { items: true } }, payments: { select: { amount: true } }, derivedDocuments: { where: { type: "INVOICE" }, select: { id: true } }, etims: { select: { id: true } } } }),
    prisma.documentSettings.findUnique({ where: { companyId: 1 }, select: { defaultTaxRate: true } }),
  ]);
  const formId = "quotation-bulk-delete-form";
  const showAll = params.show === "all";
  const { sort, direction, visible } = documentList(quotations, params.sort, params.direction, showAll);
  const selectableCount = visible.filter((quote) => !quote.etims.length && !quote.payments.length && !quote.derivedDocuments.length).length;
  return <main className="dashboard-main">
    <header className="page-title"><div><p className="eyebrow">Finance</p><h1>Quotations</h1><p className="dashboard-note">Create and manage customer quotations.</p></div><span className="prototype-badge">{quotations.length} records</span></header>
    {params.deleted === "1" && <p className="notice" role="status">Quotation deleted.</p>}
    {params.bulk === "deleted" && <p className="notice" role="status">Deleted {params.count ?? 0} quotation(s). {Number(params.blocked) > 0 && `Skipped ${params.blocked} selected record(s) that could not be deleted.`}</p>}
    {params.bulk === "none" && <p className="notice notice-error" role="alert">Select at least one quotation to delete.</p>}
    {params.error === "invalid" && <p className="notice notice-error" role="alert">Check the customer, terms, and line item values. Discounts cannot exceed the line amount.</p>}
    {params.error === "customer" && <p className="notice notice-error" role="alert">Choose a customer that still exists.</p>}
    {params.error === "setup" && <p className="notice notice-error" role="alert">Run the sample database seed before creating quotations.</p>}
    <section className="panel form-panel"><div className="panel-heading"><div><p className="eyebrow">New document</p><h3>New quotation</h3></div></div>
      <QuotationForm customers={customers} defaultTaxRate={documentSettings?.defaultTaxRate ?? 0} preparedBy={staff?.name ?? ""} />
    </section>
    <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">Quotation workspace</p><h3>All quotations</h3></div></div><DocumentListControls path="/dashboard/quotations" sort={sort} direction={direction} showAll={showAll} count={quotations.length} />
      {quotations.length === 0 ? <p className="empty-state">No quotations yet. Create one below.</p> : <div className="table-scroll"><table><thead><tr><th><DocumentBulkDeleteToolbar formId={formId} type="QUOTATION" label="quotations" selectableCount={selectableCount} /></th><th>Number</th><th>Customer</th><th>Items</th><th>Linked invoices</th><th>Total</th><th>Created</th><th>Actions</th><th>Delete</th></tr></thead><tbody>{visible.map((quote) => { const deleteBlocked = quote.etims.length > 0 || quote.payments.length > 0 || quote.derivedDocuments.length > 0; return <tr key={quote.id}><td><input type="checkbox" name="documentIds" form={formId} value={quote.id} disabled={deleteBlocked} aria-label={`Select quotation ${quote.number}`} /></td><td><Link className="table-action" href={`/dashboard/documents/${quote.id}`}>{quote.number}</Link></td><td>{quote.customer.name}{quote.customer.company && ` · ${quote.customer.company}`}</td><td>{quote._count.items}</td><td>{quote.derivedDocuments.length}</td><td>{formatDocumentCurrency(quote.total, quote.currency)}</td><td>{quote.createdAt.toLocaleDateString("en")}</td><td><Link className="table-action" href={`/dashboard/documents/${quote.id}`}>View quotation</Link></td><td><form action={deleteDocumentRecord} data-single-submit data-confirm={`Delete quotation ${quote.number}? This cannot be undone.`}><input type="hidden" name="documentId" value={quote.id} /><button className="table-delete-button" type="submit" disabled={deleteBlocked} title={deleteBlocked ? "Resolve linked receipts, invoices, or eTIMS records before deleting." : `Delete quotation ${quote.number}`} aria-label={`Delete quotation ${quote.number}`}>Delete</button></form></td></tr>; })}</tbody></table></div>}
    </section>

  </main>;
}
