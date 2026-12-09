import { useState, useEffect } from 'react';
import { X, Paperclip } from 'lucide-react';
import api from '../../services/api.js';
import { inr, fmtDate } from './financeUi.jsx';

const TYPE_LABEL = {
  CAPITAL_JOURNAL: 'Capital Journal Voucher', DEBIT_NOTE: 'Debit Note', CREDIT_NOTE: 'Credit Note',
  JOURNAL: 'Journal Voucher', CONTRA: 'Contra Entry', PAYMENT: 'Payment Voucher',
  RECEIPT: 'Receipt Voucher', PETTY_CASH: 'Petty Cash Entry', VENDOR_INVOICE: 'Vendor Invoice', PURCHASE: 'Purchase Entry', PURCHASE_RETURN: 'Purchase Return', SALES: 'Sales Invoice',
};

// Fetch with the login token, then hand the file to the browser
async function downloadAttachment(v) {
  const r = await api.get(`/finance/vouchers/${v.id}/attachment`, { responseType: 'blob' });
  const url = URL.createObjectURL(r.data);
  const a = document.createElement('a');
  a.href = url; a.download = v.attachment.fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read-only view of a posted voucher: header details, items (notes) and the ledger postings */
export default function VoucherView({ id, onClose }) {
  const [v, setV] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/finance/vouchers/${id}`).then((r) => setV(r.data)).catch((e) => setError(e.response?.data?.error || 'Could not load the voucher')); }, [id]);
  const dr = v?.lines.reduce((s, l) => s + l.debit, 0) || 0;
  const cr = v?.lines.reduce((s, l) => s + l.credit, 0) || 0;
  const info = (label, value) => (value ? <div><p className="text-[11px] text-gray-400">{label}</p><p className="text-sm font-medium text-gray-900">{value}</p></div> : null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{v ? `${TYPE_LABEL[v.type]} · ${v.voucherNo}` : 'Voucher'}</h2>
            {v?.status === 'CANCELLED' && <p className="text-xs font-semibold text-red-600">Cancelled: {v.cancelReason}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!v && !error && <p className="py-10 text-center text-sm text-gray-400">Loading…</p>}
          {v && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {info('Date', fmtDate(v.date))}{info('Branch', v.branch)}{info('Reference', v.referenceNo)}
                {info(v.type === 'VENDOR_INVOICE' ? 'Vendor' : 'Party', v.partyAccount?.name)}{info('Paid To', v.payee)}{info('Party GSTIN', v.partyGstin)}{info('Place of Supply', v.placeOfSupply)}
                {info(v.type === 'VENDOR_INVOICE' ? 'Original Bill' : 'Original Invoice', v.originalInvoiceNo ? `${v.originalInvoiceNo}${v.originalInvoiceDate ? ` (${fmtDate(v.originalInvoiceDate)})` : ''}` : null)}
                {info('Reverse Charge', v.type === 'DEBIT_NOTE' || v.type === 'CREDIT_NOTE' ? (v.reverseCharge ? 'Yes' : 'No') : null)}
              </div>

              {v.items.length > 0 && (
                <div className="rounded-xl border border-gray-100 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50"><tr className="text-left text-[11px] uppercase text-gray-500">
                      <th className="px-3 py-2">Item</th><th className="px-3 py-2">HSN/SAC</th><th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">GST %</th>{v.type === 'VENDOR_INVOICE' && <><th className="px-3 py-2">Ledger</th><th className="px-3 py-2 text-right">TDS</th></>}<th className="px-3 py-2 text-right">Total</th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {v.items.map((i) => (
                        <tr key={i.id}><td className="px-3 py-2">{i.description}</td><td className="px-3 py-2">{i.hsnSac || '—'}</td>
                          <td className="px-3 py-2 text-right">{i.qty}</td><td className="px-3 py-2 text-right">{inr(i.rate)}</td>
                          <td className="px-3 py-2 text-right">{i.gstRate}%</td>{v.type === 'VENDOR_INVOICE' && <><td className="px-3 py-2">{i.ledger || '—'}</td><td className="px-3 py-2 text-right">{i.tdsSection ? `${inr(i.tdsAmount)} (${i.tdsSection.split('_')[0]} @ ${i.tdsRate}%)` : '—'}</td></>}<td className="px-3 py-2 text-right">{inr(i.total)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="px-3 py-2 border-t border-gray-100 text-sm flex justify-end gap-6 text-gray-600">
                    <span>Taxable {inr(v.taxableAmount)}</span>
                    {v.igst ? <span>IGST {inr(v.igst)}</span> : <span>CGST {inr(v.cgst)} · SGST {inr(v.sgst)}</span>}
                    <span className="font-bold text-gray-900">Total {inr(v.total)}</span>{v.tdsAmount > 0 && <span className="font-bold text-brand-600">TDS {inr(v.tdsAmount)} · Net {inr(v.total - v.tdsAmount)}</span>}
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Ledger postings</h3>
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-[11px] uppercase text-gray-500 border-b border-gray-100">
                    <th className="py-2">Account</th><th className="py-2 text-right">Debit</th><th className="py-2 text-right">Credit</th><th className="py-2 text-right">Weight</th><th className="py-2 pl-4">Narration</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-50">
                    {v.lines.map((l) => (
                      <tr key={l.id}><td className="py-2">{l.account.name}</td><td className="py-2 text-right">{l.debit ? inr(l.debit) : ''}</td>
                        <td className="py-2 text-right">{l.credit ? inr(l.credit) : ''}</td><td className="py-2 text-right">{l.weight ? `${l.weight} g` : ''}</td>
                        <td className="py-2 pl-4 text-gray-500">{l.narration || ''}</td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t border-gray-200 font-bold"><td className="py-2">Total</td><td className="py-2 text-right">{inr(dr)}</td><td className="py-2 text-right">{inr(cr)}</td><td colSpan={2} /></tr></tfoot>
                </table>
              </div>
              {v.attachment && (
                <button onClick={() => downloadAttachment(v).catch(() => setError('Could not download the attachment'))}
                  className="flex items-center gap-2 h-9 px-3 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50">
                  <Paperclip className="w-4 h-4 text-gray-400" /> {v.attachment.fileName} <span className="text-xs text-gray-400">({Math.ceil(v.attachment.size / 1024)} KB)</span>
                </button>
              )}
              {v.narration && <p className="text-sm text-gray-600"><span className="text-gray-400">Narration: </span>{v.narration}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
