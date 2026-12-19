"use client";

import { createQuotation } from "@/app/dashboard/actions";
import CustomerSelect, { type CustomerOption } from "@/components/customer-select";
import LineItemEditor from "@/components/line-item-editor";
import RichTextEditor from "@/components/rich-text-editor";
import { QUOTATION_INVOICE_TERMS } from "@/lib/document-terms";

export default function QuotationForm({ customers, defaultTaxRate, preparedBy }: { customers: CustomerOption[]; defaultTaxRate: number; preparedBy: string }) {
  return <form action={createQuotation} className="prototype-form" data-single-submit data-confirm="Create this quotation? Please review the customer, terms, and line items. Confirm once to create one quotation.">
    <CustomerSelect customers={customers} />
    <label className="line-item-full-width">Terms<textarea name="terms" maxLength={8000} rows={4} defaultValue={QUOTATION_INVOICE_TERMS} /></label>
    <div className="quotation-introduction line-item-full-width"><RichTextEditor name="quoteBody" /><label>Prepared By<input name="preparedBy" maxLength={160} defaultValue={preparedBy} placeholder="Enter name" /></label></div>
    <div className="line-item-full-width"><LineItemEditor defaultTaxRate={defaultTaxRate} /></div>
    <button className="dashboard-button" type="submit">Create quotation</button>
  </form>;
}
