// admin2.js - एडमिन: भुगतान जाँच, सेटिंग (रेट/UPI/QR), वार्षिक रिपोर्ट
import { sb, html, useState, useEffect, useCallback, inr, num, todayStr, fmtDate, fmtDateTime, toast, dbError,
  isValidPin, fetchAll, downloadCSV, PAY_KIND } from './lib.js';
import { Btn, Card, H, Field, TextArea, Select, Badge, Spinner, Empty, Stat, Modal } from './ui.js';
import { useSettings, useFarmers } from './data.js';
import { ReceiptModal } from './shared.js';

/* ---------------- भुगतान ---------------- */
export function PaymentsTab({ onChange }) {
  const { farmers } = useFarmers();
  const [filter, setFilter] = useState('pending');
  const [list, setList] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const fmap = Object.fromEntries(farmers.map((x) => [x.id, x]));

  const load = useCallback(async () => {
    let q = sb.from('payments').select('*').order('created_at', { ascending: false }).limit(200);
    if (filter !== 'all') q = q.eq('status', filter);
    const { data, error } = await q;
    if (error) toast(dbError(error), 'err');
    setList(data || []);
  }, [filter]);
  useEffect(() => { setList(null); load(); }, [filter]);

  const verify = async (p) => {
    const f = fmap[p.farmer_id];
    if (!confirm(`पहले अपने बैंक/UPI ऐप में देखें कि ${inr(p.amount)} आ चुके हैं (नंबर: ${p.txn_ref || '-'})।\n\nक्या यह भुगतान सत्यापित करें?`)) return;
    const { error } = await sb.from('payments').update({ status: 'verified' }).eq('id', p.id);
    if (error) return toast(dbError(error), 'err');
    toast(`${f ? f.full_name : ''} का भुगतान सत्यापित, रसीद बन गई`);
    load(); onChange();
  };
  const reject = async (p) => {
    const reason = prompt('अस्वीकार करने का कारण लिखें');
    if (reason === null) return;
    if (!reason.trim()) return toast('कारण लिखना ज़रूरी है', 'err');
    const { error } = await sb.from('payments').update({ status: 'rejected', reject_reason: reason.trim().slice(0, 200) }).eq('id', p.id);
    if (error) return toast(dbError(error), 'err');
    toast('भुगतान अस्वीकार किया'); load(); onChange();
  };

  const filters = [['pending', 'जाँच बाकी'], ['verified', 'सत्यापित'], ['rejected', 'अस्वीकृत'], ['all', 'सभी']];
  return html`
    <div class="flex gap-2 overflow-x-auto pb-1">
      ${filters.map(([k, l]) => html`
        <button key=${k} onClick=${() => setFilter(k)}
          class=${`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold border ${filter === k ? 'bg-brand text-white border-brand' : 'bg-white text-brand border-blue-200'}`}>${l}</button>`)}
    </div>
    <${Btn} kind="outline" full onClick=${() => setShowAdd(true)}>+ नकद / सीधा भुगतान दर्ज करें<//>
    ${!list ? html`<${Spinner} />` : !list.length ? html`<${Empty}>कोई भुगतान नहीं<//>` : list.map((p) => {
      const f = fmap[p.farmer_id];
      return html`
        <${Card} key=${p.id}>
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="font-bold truncate">${f ? f.full_name : '—'}</div>
              <div class="text-xs text-slate-500">${f ? f.mobile : ''}</div>
              <div class="text-2xl font-extrabold mt-1">${inr(p.amount)}</div>
              <div class="text-xs text-slate-500">${PAY_KIND[p.kind]} · ${p.method === 'cash' ? 'नकद' : 'UPI'} · ${fmtDate(p.paid_on)}</div>
              ${p.txn_ref ? html`<div class="text-xs break-all">ट्रांजैक्शन नंबर: <b>${p.txn_ref}</b></div>` : null}
              ${p.reject_reason ? html`<div class="text-xs text-red-600">कारण: ${p.reject_reason}</div>` : null}
            </div>
            <${Badge} kind="pay" status=${p.status} />
          </div>
          <div class="flex gap-2 mt-3">
            ${p.status === 'pending' ? html`
              <${Btn} small kind="green" onClick=${() => verify(p)}>सत्यापित करें<//>
              <${Btn} small kind="ghost" onClick=${() => reject(p)}>अस्वीकार<//>` : null}
            ${p.status === 'verified' ? html`<${Btn} small kind="outline" onClick=${() => setReceipt(p.id)}>रसीद / PDF<//>` : null}
          </div>
        <//>`;
    })}
    ${showAdd ? html`<${AddPayment} farmers=${farmers.filter((x) => x.is_active)} onClose=${() => setShowAdd(false)} onDone=${() => { setShowAdd(false); load(); }} />` : null}
    ${receipt ? html`<${ReceiptModal} paymentId=${receipt} onClose=${() => setReceipt(null)} />` : null}`;
}

function AddPayment({ farmers, onClose, onDone }) {
  const [f, setF] = useState({ farmer: '', amount: '', kind: 'payment', date: todayStr(), ref: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!f.farmer) return toast('किसान चुनें', 'err');
    if (!(amount > 0) || amount > 1000000) return toast('सही राशि डालें', 'err');
    if (f.ref && !/^[A-Za-z0-9]{6,40}$/.test(f.ref.trim())) return toast('नंबर 6 से 40 अक्षर/अंक का हो', 'err');
    if (!f.date || f.date > todayStr()) return toast('सही तारीख चुनें', 'err');
    if (!confirm(`${inr(amount)} नकद/सीधा प्राप्त हुआ है, यह दर्ज करें?`)) return;
    setBusy(true);
    const { error } = await sb.from('payments').insert({
      farmer_id: f.farmer, amount, kind: f.kind, method: 'cash', paid_on: f.date,
      txn_ref: f.ref.trim() || null, status: 'verified',
    });
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('भुगतान दर्ज हुआ, रसीद बन गई');
    onDone();
  };
  return html`
    <${Modal} title="नकद भुगतान दर्ज करें" onClose=${onClose}>
      <form onSubmit=${submit} class="space-y-3">
        <${Select} label="किसान" value=${f.farmer} onChange=${(e) => setF({ ...f, farmer: e.target.value })}>
          <option value="">-- चुनें --</option>
          ${farmers.map((x) => html`<option key=${x.id} value=${x.id}>${x.full_name} (${x.mobile})</option>`)}
        <//>
        <${Select} label="प्रकार" value=${f.kind} onChange=${(e) => setF({ ...f, kind: e.target.value })}>
          <option value="payment">भुगतान</option><option value="advance">अग्रिम</option>
        <//>
        <${Field} label="राशि (₹)" type="number" min="1" step="0.01" value=${f.amount} onChange=${(e) => setF({ ...f, amount: e.target.value })} required />
        <${Field} label="तारीख" type="date" max=${todayStr()} value=${f.date} onChange=${(e) => setF({ ...f, date: e.target.value })} required />
        <${Field} label="रेफ़रेंस नंबर (वैकल्पिक)" maxLength="40" value=${f.ref} onChange=${(e) => setF({ ...f, ref: e.target.value })} />
        <${Btn} type="submit" full busy=${busy}>दर्ज करें<//>
      </form>
    <//>`;
}

/* ---------------- सेटिंग ---------------- */
export function SettingsTab() {
  const { settings, rate, qrUrl, loading, reload } = useSettings();
  const [history, setHistory] = useState([]);
  const loadHistory = useCallback(async () => {
    const { data } = await sb.from('water_rates').select('*').order('created_at', { ascending: false }).limit(15);
    setHistory(data || []);
  }, []);
  useEffect(() => { loadHistory(); }, []);
  if (loading) return html`<${Spinner} />`;
  return html`
    <${RateForm} rate=${rate} onDone=${() => { reload(); loadHistory(); }} />
    ${history.length ? html`
      <${Card}><div class="font-semibold mb-2 text-sm">रेट का इतिहास</div>
        ${history.map((r) => html`<div key=${r.id} class="flex justify-between text-sm py-1 border-b border-slate-100">
          <span>${fmtDate(r.effective_from)} · ${r.unit_label_hi}</span><span class="font-semibold">${inr(r.rate)} ${r.is_active ? '✅ चालू' : ''}</span></div>`)}
      <//>` : null}
    <${OwnerForm} settings=${settings} onDone=${reload} />
    <${QrForm} settings=${settings} qrUrl=${qrUrl} onDone=${reload} />
    <${MyPin} />`;
}

function RateForm({ rate, onDone }) {
  const [label, setLabel] = useState(rate ? rate.unit_label_hi : '');
  const [val, setVal] = useState(rate ? String(rate.rate) : '');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const l = label.trim(); const r = Number(val);
    if (!l || l.length > 30) return toast('इकाई का नाम लिखें (जैसे घंटा, बीघा)', 'err');
    if (val === '' || !(r >= 0) || r > 1000000) return toast('सही रेट डालें', 'err');
    if (!confirm(`नया रेट: ${inr(r)} प्रति ${l}\nपुराने उपयोग के रिकॉर्ड पुराने रेट पर ही रहेंगे। सेव करें?`)) return;
    setBusy(true);
    if (rate) {
      const off = await sb.from('water_rates').update({ is_active: false }).eq('is_active', true);
      if (off.error) { setBusy(false); return toast(dbError(off.error), 'err'); }
    }
    const { error } = await sb.from('water_rates').insert({ unit_type: l, unit_label_hi: l, rate: r, is_active: true, effective_from: todayStr() });
    if (error && rate) await sb.from('water_rates').update({ is_active: true }).eq('id', rate.id);
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('पानी का रेट सेव हो गया'); onDone();
  };
  return html`
    <${Card}>
      <${H}>पानी का रेट और इकाई<//>
      ${rate ? html`<div class="rounded-xl bg-brand-soft p-3 text-sm mb-3">अभी चालू: <b>${inr(rate.rate)}</b> प्रति <b>${rate.unit_label_hi}</b></div>`
        : html`<div class="rounded-xl bg-amber-50 text-amber-800 p-3 text-sm mb-3">अभी कोई रेट तय नहीं है। उपयोग दर्ज करने से पहले रेट डालें।</div>`}
      <form onSubmit=${submit} class="space-y-3">
        <${Field} label="इकाई का नाम" maxLength="30" value=${label} onChange=${(e) => setLabel(e.target.value)} required hint="जिस हिसाब से पानी का पैसा लेते हैं, वह लिखें" />
        <div class="flex flex-wrap gap-2">
          ${['घंटा', 'बीघा', 'एकड़', 'मिनट'].map((u) => html`<button key=${u} type="button" onClick=${() => setLabel(u)} class="rounded-full border border-blue-200 text-brand text-sm px-3 py-1">${u}</button>`)}
        </div>
        <${Field} label=${`रेट (₹ प्रति ${label || 'इकाई'})`} type="number" inputMode="decimal" min="0" step="0.01" value=${val} onChange=${(e) => setVal(e.target.value)} required />
        <${Btn} type="submit" full busy=${busy}>रेट सेव करें<//>
      </form>
    <//>`;
}

function OwnerForm({ settings, onDone }) {
  const [f, setF] = useState({
    owner: settings ? settings.owner_name : '', upi: settings && settings.upi_id ? settings.upi_id : '',
    note: settings && settings.payment_note_hi ? settings.payment_note_hi : '', mins: settings ? String(settings.default_minutes) : '60',
  });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const mins = parseInt(f.mins, 10);
    if (!f.owner.trim()) return toast('मालिक का नाम लिखें', 'err');
    if (f.upi.trim() && !/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(f.upi.trim())) return toast('UPI ID सही नहीं है (जैसे name@bank)', 'err');
    if (!(mins > 0 && mins <= 1440)) return toast('प्रति बुकिंग समय 1 से 1440 मिनट हो', 'err');
    setBusy(true);
    const { error } = await sb.from('settings').update({
      owner_name: f.owner.trim(), upi_id: f.upi.trim() || null, payment_note_hi: f.note.trim() || null,
      default_minutes: mins, updated_at: new Date().toISOString(),
    }).eq('id', 1);
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('सेटिंग सेव हो गई'); onDone();
  };
  return html`
    <${Card}>
      <${H}>मालिक और UPI की जानकारी<//>
      <form onSubmit=${submit} class="space-y-3">
        <${Field} label="मालिक का नाम" maxLength="80" value=${f.owner} onChange=${(e) => setF({ ...f, owner: e.target.value })} required />
        <${Field} label="UPI ID" maxLength="60" value=${f.upi} onChange=${(e) => setF({ ...f, upi: e.target.value })} placeholder="name@bank" />
        <${TextArea} label="भुगतान का निर्देश (किसान को दिखेगा)" maxLength="200" value=${f.note} onChange=${(e) => setF({ ...f, note: e.target.value })} />
        <${Field} label="हर बुकिंग का सामान्य समय (मिनट) - इंतज़ार का अनुमान इसी से बनता है" type="number" min="1" max="1440" value=${f.mins} onChange=${(e) => setF({ ...f, mins: e.target.value })} />
        <${Btn} type="submit" full busy=${busy}>सेव करें<//>
      </form>
    <//>`;
}

function QrForm({ settings, qrUrl, onDone }) {
  const [busy, setBusy] = useState(false);
  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return toast('केवल PNG, JPG या WEBP फोटो चुनें', 'err');
    if (file.size > 2 * 1024 * 1024) return toast('फोटो 2 MB से छोटी हो', 'err');
    setBusy(true);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `upi-qr-${Date.now()}.${ext}`;
    const up = await sb.storage.from('qr').upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) { setBusy(false); return toast(dbError(up.error), 'err'); }
    const { error } = await sb.from('settings').update({ qr_path: path, updated_at: new Date().toISOString() }).eq('id', 1);
    if (!error && settings && settings.qr_path) await sb.storage.from('qr').remove([settings.qr_path]);
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('QR कोड अपलोड हो गया'); onDone();
  };
  return html`
    <${Card}>
      <${H}>UPI QR कोड<//>
      ${qrUrl ? html`<img src=${qrUrl} alt="UPI QR" class="mx-auto w-48 rounded-2xl border border-blue-100 p-2" />` : html`<${Empty}>अभी QR अपलोड नहीं है<//>`}
      <label class="block mt-3">
        <span class=${`inline-flex w-full items-center justify-center rounded-xl bg-brand text-white font-semibold px-4 py-3 ${busy ? 'opacity-50' : ''}`}>${busy ? 'अपलोड हो रहा है...' : 'QR फोटो चुनें / बदलें'}</span>
        <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" disabled=${busy} onChange=${upload} />
      </label>
    <//>`;
}

function MyPin() {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!isValidPin(pin)) return toast('PIN ठीक 6 अंकों का हो', 'err');
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pin });
    setBusy(false);
    if (error) return toast(error.message, 'err');
    setPin(''); toast('आपका PIN बदल गया');
  };
  return html`
    <${Card}>
      <${H}>मेरा PIN बदलें<//>
      <form onSubmit=${submit} class="space-y-3">
        <${Field} label="नया PIN (6 अंक)" type="password" inputMode="numeric" maxLength="6" value=${pin} onChange=${(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <${Btn} type="submit" kind="outline" full busy=${busy}>PIN बदलें<//>
      </form>
    <//>`;
}

/* ---------------- वार्षिक रिपोर्ट ---------------- */
const MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const istDate = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function ReportsTab() {
  const yearNow = new Date().getFullYear();
  const [year, setYear] = useState(yearNow);
  const [d, setD] = useState(null);
  const { farmers } = useFarmers();
  const { rate } = useSettings();

  useEffect(() => {
    setD(null);
    (async () => {
      try {
        const from = new Date(`${year}-01-01T00:00:00+05:30`).toISOString();
        const to = new Date(`${year + 1}-01-01T00:00:00+05:30`).toISOString();
        const [bk, us, py, bl] = await Promise.all([
          fetchAll(() => sb.from('bookings').select('id,booking_date,status,farmer_id').gte('booking_date', `${year}-01-01`).lte('booking_date', `${year}-12-31`).order('id')),
          fetchAll(() => sb.from('water_usage').select('id,farmer_id,quantity,amount,created_at').gte('created_at', from).lt('created_at', to).order('id')),
          fetchAll(() => sb.from('payments').select('id,farmer_id,amount,paid_on').eq('status', 'verified').gte('paid_on', `${year}-01-01`).lte('paid_on', `${year}-12-31`).order('id')),
          sb.from('farmer_balances').select('*'),
        ]);
        setD({ bk, us, py, bl: bl.data || [] });
      } catch (e) { toast(dbError(e), 'err'); setD({ bk: [], us: [], py: [], bl: [] }); }
    })();
  }, [year]);

  if (!d) return html`<${Spinner} />`;
  const unit = rate ? rate.unit_label_hi : '';
  const months = MONTHS.map((m, i) => ({ m, bookings: 0, qty: 0, charged: 0, paid: 0 }));
  d.bk.forEach((b) => { if (b.status === 'completed') months[Number(b.booking_date.slice(5, 7)) - 1].bookings++; });
  d.us.forEach((u) => { const i = Number(istDate(u.created_at).slice(5, 7)) - 1; months[i].qty += Number(u.quantity); months[i].charged += Number(u.amount); });
  d.py.forEach((p) => { months[Number(p.paid_on.slice(5, 7)) - 1].paid += Number(p.amount); });
  const byFarmer = {};
  const ensure = (id) => (byFarmer[id] = byFarmer[id] || { qty: 0, charged: 0, paid: 0 });
  d.us.forEach((u) => { const r = ensure(u.farmer_id); r.qty += Number(u.quantity); r.charged += Number(u.amount); });
  d.py.forEach((p) => { ensure(p.farmer_id).paid += Number(p.amount); });
  const names = Object.fromEntries(farmers.map((x) => [x.id, x.full_name]));
  const frows = Object.entries(byFarmer).map(([id, r]) => ({ id, name: names[id] || '—', ...r })).sort((a, b) => b.charged - a.charged);
  const tot = months.reduce((a, m) => ({ b: a.b + m.bookings, q: a.q + m.qty, c: a.c + m.charged, p: a.p + m.paid }), { b: 0, q: 0, c: 0, p: 0 });
  const allDue = d.bl.reduce((a, b) => a + Math.max(0, Number(b.total_charged) - Number(b.total_paid)), 0);

  const csv = () => {
    const rows = [[`वार्षिक रिपोर्ट ${year}`], [], ['महीना', 'पूरी बुकिंग', `पानी (${unit})`, 'खर्च ₹', 'जमा ₹']];
    months.forEach((m) => rows.push([m.m, m.bookings, m.qty, m.charged, m.paid]));
    rows.push(['कुल', tot.b, tot.q, tot.c, tot.p], [], ['किसान', `पानी (${unit})`, 'खर्च ₹', 'जमा ₹', 'अंतर ₹']);
    frows.forEach((r) => rows.push([r.name, r.qty, r.charged, r.paid, r.charged - r.paid]));
    downloadCSV(`tubewell-report-${year}.csv`, rows);
  };

  return html`
    <div class="flex gap-2 items-end no-print">
      <div class="flex-1"><${Select} label="साल" value=${year} onChange=${(e) => setYear(Number(e.target.value))}>
        ${[yearNow, yearNow - 1, yearNow - 2, yearNow - 3].map((y) => html`<option key=${y} value=${y}>${y}</option>`)}
      <//></div>
      <${Btn} kind="outline" onClick=${csv}>CSV<//>
      <${Btn} onClick=${() => window.print()}>PDF / प्रिंट<//>
    </div>
    <div id="print-area" class="space-y-3 bg-mist">
      <div class="font-bold text-lg">स्मार्ट ट्यूबवेल: वार्षिक रिपोर्ट ${year}</div>
      <div class="grid grid-cols-2 gap-2">
        <${Stat} label="पूरी हुई बुकिंग" value=${tot.b} />
        <${Stat} label=${`कुल पानी${unit ? ' (' + unit + ')' : ''}`} value=${num(tot.q)} />
        <${Stat} label="कुल खर्च (बिल)" value=${inr(tot.c)} />
        <${Stat} label="कुल जमा" value=${inr(tot.p)} tone="text-green-700" />
      </div>
      <${Stat} label="सभी किसानों का कुल बकाया (आज तक)" value=${inr(allDue)} tone="text-red-600" />
      <${Card}>
        <div class="font-semibold mb-2">महीने के हिसाब से</div>
        <div class="overflow-x-auto"><table class="w-full text-sm">
          <thead><tr class="text-left text-slate-500 border-b"><th class="py-1">महीना</th><th>बुकिंग</th><th>पानी</th><th>खर्च</th><th class="text-right">जमा</th></tr></thead>
          <tbody>${months.map((m) => html`<tr key=${m.m} class="border-b border-slate-100">
            <td class="py-1.5">${m.m}</td><td>${m.bookings}</td><td>${num(m.qty)}</td><td>${inr(m.charged)}</td><td class="text-right">${inr(m.paid)}</td></tr>`)}</tbody>
        </table></div>
      <//>
      <${Card}>
        <div class="font-semibold mb-2">किसान के हिसाब से</div>
        ${!frows.length ? html`<${Empty}>इस साल कोई रिकॉर्ड नहीं<//>` : html`
        <div class="overflow-x-auto"><table class="w-full text-sm">
          <thead><tr class="text-left text-slate-500 border-b"><th class="py-1">किसान</th><th>पानी</th><th>खर्च</th><th>जमा</th><th class="text-right">अंतर</th></tr></thead>
          <tbody>${frows.map((r) => html`<tr key=${r.id} class="border-b border-slate-100">
            <td class="py-1.5">${r.name}</td><td>${num(r.qty)}</td><td>${inr(r.charged)}</td><td>${inr(r.paid)}</td>
            <td class=${`text-right font-semibold ${r.charged - r.paid > 0 ? 'text-red-600' : 'text-green-700'}`}>${inr(r.charged - r.paid)}</td></tr>`)}</tbody>
        </table></div>`}
      <//>
      <div class="text-xs text-slate-500">नोट: अगर साल के बीच में इकाई बदली गई है तो मात्रा सीधे जोड़ी गई है। रिपोर्ट बनी: ${fmtDateTime(new Date())}</div>
    </div>`;
}
