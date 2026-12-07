// shared.js - रसीद, हिसाब की पर्ची (Statement) - किसान और एडमिन दोनों इस्तेमाल करते हैं
import { sb, html, useState, useEffect, inr, num, fmtDate, fmtDateTime, PAY_KIND, toast, dbError } from './lib.js';
import { Btn, Card, Modal, Empty, Spinner, Stat } from './ui.js';

export function ReceiptModal({ paymentId, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    (async () => {
      const { data: r, error } = await sb.from('receipts').select('*').eq('payment_id', paymentId).maybeSingle();
      if (error || !r) { toast(error ? dbError(error) : 'रसीद नहीं मिली', 'err'); onClose(); return; }
      const [{ data: p }, { data: f }, { data: s }] = await Promise.all([
        sb.from('payments').select('*').eq('id', paymentId).maybeSingle(),
        sb.from('profiles').select('full_name,mobile,village').eq('id', r.farmer_id).maybeSingle(),
        sb.from('settings').select('owner_name').eq('id', 1).maybeSingle(),
      ]);
      setD({ r, p, f, s });
    })();
  }, [paymentId]);
  return html`
    <${Modal} title="डिजिटल रसीद" onClose=${onClose}>
      ${!d ? html`<${Spinner} />` : html`
        <div id="print-area" class="border-2 border-brand rounded-2xl p-5 bg-white">
          <div class="text-center">
            <div class="text-3xl">💧</div>
            <div class="text-xl font-extrabold text-brand">स्मार्ट ट्यूबवेल</div>
            <div class="text-sm text-slate-600">मालिक: ${d.s ? d.s.owner_name : ''}</div>
            <div class="mt-1 inline-block bg-brand-soft text-brand font-bold rounded-full px-3 py-1 text-sm">भुगतान रसीद</div>
          </div>
          <div class="mt-4 space-y-2 text-sm">
            ${[
              ['रसीद नंबर', d.r.receipt_no], ['तारीख', fmtDateTime(d.r.issued_at)],
              ['किसान', d.f ? d.f.full_name : ''], ['मोबाइल', d.f ? d.f.mobile : ''],
              ['गाँव', d.f && d.f.village ? d.f.village : '-'],
              ['प्रकार', d.p ? PAY_KIND[d.p.kind] : ''], ['तरीका', d.p ? (d.p.method === 'cash' ? 'नकद' : 'UPI') : ''],
              ['ट्रांजैक्शन नंबर', d.p && d.p.txn_ref ? d.p.txn_ref : '-'],
            ].map(([k, v]) => html`
              <div key=${k} class="flex justify-between gap-3 border-b border-dashed border-slate-200 pb-1.5">
                <span class="text-slate-500">${k}</span><span class="font-semibold text-right break-all">${v}</span>
              </div>`)}
          </div>
          <div class="mt-4 rounded-xl bg-brand text-white text-center py-3">
            <div class="text-xs opacity-80">प्राप्त राशि</div>
            <div class="text-3xl font-extrabold">${inr(d.r.amount)}</div>
          </div>
          <div class="text-center text-xs text-slate-500 mt-3">यह कंप्यूटर द्वारा बनाई गई रसीद है। मालिक द्वारा सत्यापित।</div>
        </div>
        <div class="no-print mt-4"><${Btn} full onClick=${() => window.print()}>PDF सेव / प्रिंट करें<//>
        <div class="text-xs text-slate-500 text-center mt-2">खुलने वाली विंडो में "Save as PDF" चुनें</div></div>`}
    <//>`;
}

// किसी किसान का पूरा हिसाब: पानी का उपयोग + भुगतान
export function Statement({ farmerId, farmerName, unitLabel }) {
  const yearNow = new Date().getFullYear();
  const [year, setYear] = useState('all');
  const [usage, setUsage] = useState(null);
  const [pays, setPays] = useState([]);
  const [receiptFor, setReceiptFor] = useState(null);

  useEffect(() => {
    (async () => {
      const [u, p] = await Promise.all([
        sb.from('water_usage').select('*').eq('farmer_id', farmerId).order('created_at', { ascending: false }).limit(1000),
        sb.from('payments').select('*').eq('farmer_id', farmerId).eq('status', 'verified').order('paid_on', { ascending: false }).limit(1000),
      ]);
      setUsage(u.data || []);
      setPays(p.data || []);
    })();
  }, [farmerId]);

  if (!usage) return html`<${Spinner} />`;
  const inYear = (d) => year === 'all' || String(d).slice(0, 4) === String(year);
  const U = usage.filter((x) => inYear(x.created_at.slice(0, 10)));
  const P = pays.filter((x) => inYear(x.paid_on));
  const qty = U.reduce((a, x) => a + Number(x.quantity), 0);
  const charged = U.reduce((a, x) => a + Number(x.amount), 0);
  const paid = P.reduce((a, x) => a + Number(x.amount), 0);
  const due = charged - paid;

  return html`
    <div>
      <div class="no-print flex gap-2 mb-3 items-center">
        <select value=${year} onChange=${(e) => setYear(e.target.value)} class="rounded-xl border border-slate-300 px-3 py-2 text-sm">
          <option value="all">पूरा रिकॉर्ड</option>
          ${[yearNow, yearNow - 1, yearNow - 2].map((y) => html`<option key=${y} value=${y}>${y}</option>`)}
        </select>
        <${Btn} small kind="outline" onClick=${() => window.print()}>प्रिंट / PDF<//>
      </div>
      <div id="print-area" class="bg-white">
        ${farmerName ? html`<div class="font-bold mb-2">${farmerName} का हिसाब</div>` : null}
        <div class="grid grid-cols-2 gap-2 mb-3">
          <${Stat} label="कुल पानी" value=${num(qty) + (unitLabel ? ' ' + unitLabel : '')} />
          <${Stat} label="कुल खर्च" value=${inr(charged)} />
          <${Stat} label="कुल जमा" value=${inr(paid)} tone="text-green-700" />
          <${Stat} label=${due >= 0 ? 'बकाया' : 'अग्रिम बचा'} value=${inr(Math.abs(due))} tone=${due > 0 ? 'text-red-600' : 'text-green-700'} />
        </div>
        <div class="font-semibold text-sm mb-1">पानी का उपयोग</div>
        ${!U.length ? html`<${Empty}>कोई रिकॉर्ड नहीं<//>` : html`
          <div class="overflow-x-auto"><table class="w-full text-sm">
            <thead><tr class="text-left text-slate-500 border-b"><th class="py-1">तारीख</th><th>मात्रा</th><th>रेट</th><th class="text-right">राशि</th></tr></thead>
            <tbody>${U.map((x) => html`
              <tr key=${x.id} class="border-b border-slate-100 align-top">
                <td class="py-1.5">${fmtDate(x.created_at)}</td>
                <td>${num(x.quantity)} ${x.unit_label_hi || ''}${x.filling_details ? html`<div class="text-xs text-slate-500">${x.filling_details}</div>` : null}</td>
                <td>${inr(x.rate)}</td><td class="text-right font-semibold">${inr(x.amount)}</td>
              </tr>`)}</tbody></table></div>`}
        <div class="font-semibold text-sm mb-1 mt-4">जमा किए गए भुगतान</div>
        ${!P.length ? html`<${Empty}>कोई भुगतान नहीं<//>` : html`
          <div class="overflow-x-auto"><table class="w-full text-sm">
            <thead><tr class="text-left text-slate-500 border-b"><th class="py-1">तारीख</th><th>प्रकार</th><th>नंबर</th><th class="text-right">राशि</th></tr></thead>
            <tbody>${P.map((x) => html`
              <tr key=${x.id} class="border-b border-slate-100">
                <td class="py-1.5">${fmtDate(x.paid_on)}</td><td>${PAY_KIND[x.kind]}</td>
                <td class="break-all">${x.txn_ref || (x.method === 'cash' ? 'नकद' : '-')}</td>
                <td class="text-right font-semibold">${inr(x.amount)}
                  <button class="no-print block ml-auto text-xs text-brand underline" onClick=${() => setReceiptFor(x.id)}>रसीद</button></td>
              </tr>`)}</tbody></table></div>`}
      </div>
      ${receiptFor ? html`<${ReceiptModal} paymentId=${receiptFor} onClose=${() => setReceiptFor(null)} />` : null}
    </div>`;
}
