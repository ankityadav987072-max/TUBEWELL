// admin.js - एडमिन (मालिक) का ऐप: क्यू, किसान। भुगतान/सेटिंग/रिपोर्ट admin2.js में हैं
import { sb, html, useState, useEffect, useCallback, inr, num, todayStr, fmtDate, fmtTime, waitText, waLink,
  toast, dbError, isValidMobile, isValidPin } from './lib.js';
import { Btn, LinkBtn, Card, H, Field, TextArea, Select, Badge, Spinner, Empty, Stat, Shell, Modal } from './ui.js';
import { useQueue, useSettings, useFarmers } from './data.js';
import { TokenHero } from './queue.js';
import { Statement } from './shared.js';
import { PaymentsTab, SettingsTab, ReportsTab } from './admin2.js';

export default function AdminApp({ profile, onLogout }) {
  const [tab, setTab] = useState('queue');
  const [pending, setPending] = useState(0);

  const loadPending = useCallback(async () => {
    const { count } = await sb.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    setPending(count || 0);
  }, []);
  useEffect(() => {
    loadPending();
    const ch = sb.channel('admin-pay-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'payments' },
        () => { toast('नया भुगतान जाँच के लिए आया है'); loadPending(); })
      .subscribe();
    const t = setInterval(loadPending, 30000);
    return () => { clearInterval(t); sb.removeChannel(ch); };
  }, []);

  const tabs = [
    { id: 'queue', icon: '🎫', label: 'क्यू' },
    { id: 'farmers', icon: '👨‍🌾', label: 'किसान' },
    { id: 'payments', icon: '💰', label: 'भुगतान', badge: pending || null },
    { id: 'settings', icon: '⚙️', label: 'सेटिंग' },
    { id: 'reports', icon: '📊', label: 'रिपोर्ट' },
  ];
  return html`
    <${Shell} title=${'मालिक: ' + profile.full_name} subtitle="एडमिन पैनल" tabs=${tabs} tab=${tab} setTab=${setTab} onLogout=${onLogout}>
      ${tab === 'queue' ? html`<${QueueTab} />` : null}
      ${tab === 'farmers' ? html`<${FarmersTab} />` : null}
      ${tab === 'payments' ? html`<${PaymentsTab} onChange=${loadPending} />` : null}
      ${tab === 'settings' ? html`<${SettingsTab} />` : null}
      ${tab === 'reports' ? html`<${ReportsTab} />` : null}
    <//>`;
}

/* ---------------- क्यू ---------------- */
function QueueTab() {
  const [date, setDate] = useState(todayStr());
  const { rows: qrows, loading } = useQueue(date);
  const { farmers } = useFarmers();
  const [list, setList] = useState(null);
  const [usage, setUsage] = useState({});
  const [fieldMap, setFieldMap] = useState({});
  const [showAdd, setShowAdd] = useState(false);
  const [usageFor, setUsageFor] = useState(null);

  const load = useCallback(async () => {
    const { data: bs, error } = await sb.from('bookings').select('*').eq('booking_date', date).order('token_no');
    if (error) return toast(dbError(error), 'err');
    setList(bs || []);
    const ids = (bs || []).map((b) => b.id);
    const fids = [...new Set((bs || []).map((b) => b.field_id).filter(Boolean))];
    const [u, f] = await Promise.all([
      ids.length ? sb.from('water_usage').select('*').in('booking_id', ids) : { data: [] },
      fids.length ? sb.from('fields').select('id,name').in('id', fids) : { data: [] },
    ]);
    setUsage(Object.fromEntries((u.data || []).map((x) => [x.booking_id, x])));
    setFieldMap(Object.fromEntries((f.data || []).map((x) => [x.id, x.name])));
  }, [date]);

  useEffect(() => {
    setList(null);
    load();
    const ch = sb.channel('admin-q-' + date + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => load())
      .subscribe();
    const t = setInterval(load, 20000);
    return () => { clearInterval(t); sb.removeChannel(ch); };
  }, [date]);

  const fmap = Object.fromEntries(farmers.map((x) => [x.id, x]));
  const running = (list || []).find((b) => b.status === 'in_progress');

  const setStatus = async (b, status, extra = {}) => {
    const { error } = await sb.from('bookings').update({ status, ...extra }).eq('id', b.id);
    if (error) return toast(dbError(error), 'err');
    toast(status === 'in_progress' ? `टोकन ${b.token_no} चालू` : status === 'completed' ? `टोकन ${b.token_no} पूरा` : `टोकन ${b.token_no} रद्द`);
    await load();
    if (status === 'completed') setUsageFor(b);
  };
  const cancel = (b) => {
    const reason = prompt('रद्द करने का कारण (खाली छोड़ सकते हैं)');
    if (reason === null) return;
    setStatus(b, 'cancelled', { cancel_reason: reason.trim().slice(0, 200) || null });
  };
  const startNext = () => {
    const next = (list || []).find((b) => b.status === 'waiting');
    if (running) return toast('पहले चालू टोकन को पूरा करें', 'err');
    if (!next) return toast('कोई टोकन प्रतीक्षा में नहीं है', 'err');
    setStatus(next, 'in_progress');
  };
  const setMinutes = async (b) => {
    const v = prompt('इस बुकिंग का अनुमानित समय (मिनट में)', b.expected_minutes || '');
    if (v === null) return;
    const n = parseInt(v, 10);
    if (!(n > 0 && n <= 1440)) return toast('सही मिनट डालें', 'err');
    const { error } = await sb.from('bookings').update({ expected_minutes: n }).eq('id', b.id);
    if (error) return toast(dbError(error), 'err');
    load();
  };

  return html`
    <${TokenHero} rows=${qrows} loading=${loading} dateLabel=${fmtDate(date)} />
    <div class="flex gap-2 items-end">
      <div class="flex-1"><${Field} label="तारीख" type="date" value=${date} onChange=${(e) => e.target.value && setDate(e.target.value)} /></div>
      <${Btn} onClick=${startNext}>अगला टोकन शुरू करें<//>
    </div>
    <${Btn} kind="outline" full onClick=${() => setShowAdd(true)}>+ किसान की बुकिंग जोड़ें<//>

    ${!list ? html`<${Spinner} />` : !list.length ? html`<${Empty}>इस तारीख की कोई बुकिंग नहीं<//>` : list.map((b) => {
      const f = fmap[b.farmer_id]; const u = usage[b.id];
      return html`
        <${Card} key=${b.id} cls=${b.status === 'in_progress' ? 'row-live border-aqua' : b.status === 'cancelled' ? 'opacity-60' : ''}>
          <div class="flex items-start gap-3">
            <div class=${`w-12 h-12 rounded-full flex items-center justify-center text-xl font-extrabold ${b.status === 'in_progress' ? 'bg-aqua text-white' : 'bg-brand-soft text-brand'}`}>${b.token_no}</div>
            <div class="flex-1 min-w-0">
              <div class="font-bold truncate">${f ? f.full_name : '—'}</div>
              <div class="text-xs text-slate-500">${f ? f.mobile : ''}${f && f.village ? ' · ' + f.village : ''}</div>
              <div class="text-xs text-slate-500">${fmtTime(b.booking_time) ? 'समय ' + fmtTime(b.booking_time) : ''}${b.field_id && fieldMap[b.field_id] ? ' · खेत: ' + fieldMap[b.field_id] : ''}${b.expected_minutes ? ' · ' + b.expected_minutes + ' मिनट' : ''}</div>
              ${b.filling_notes ? html`<div class="text-xs mt-1 bg-slate-50 rounded-lg px-2 py-1">${b.filling_notes}</div>` : null}
              ${b.cancel_reason ? html`<div class="text-xs text-red-600 mt-1">कारण: ${b.cancel_reason}</div>` : null}
              ${u ? html`<div class="text-xs mt-1 text-green-700 font-semibold">उपयोग: ${num(u.quantity)} ${u.unit_label_hi || ''} = ${inr(u.amount)}</div>` : null}
            </div>
            <${Badge} status=${b.status} />
          </div>
          <div class="flex flex-wrap gap-2 mt-3">
            ${b.status === 'waiting' ? html`<${Btn} small onClick=${() => setStatus(b, 'in_progress')} disabled=${!!running}>शुरू करें<//>` : null}
            ${b.status === 'in_progress' ? html`<${Btn} small kind="green" onClick=${() => setStatus(b, 'completed')}>पूरा करें<//>` : null}
            ${b.status === 'completed' && !u ? html`<${Btn} small kind="outline" onClick=${() => setUsageFor(b)}>उपयोग दर्ज करें<//>` : null}
            ${b.status === 'waiting' || b.status === 'in_progress' ? html`<${Btn} small kind="ghost" onClick=${() => cancel(b)}>रद्द<//>` : null}
            ${b.status === 'waiting' ? html`<${Btn} small kind="ghost" onClick=${() => setMinutes(b)}>⏱ समय<//>` : null}
            ${f && (b.status === 'waiting' || b.status === 'in_progress') ? html`
              <${LinkBtn} small href=${waLink(f.mobile, b.status === 'in_progress'
                ? `${f.full_name} जी, आपका टोकन ${b.token_no} चालू है। कृपया खेत पर पहुँचें।`
                : `${f.full_name} जी, आपका ट्यूबवेल टोकन ${b.token_no} है (${fmtDate(b.booking_date)})। आपकी बारी आने पर बताया जाएगा।`)}>WhatsApp<//>` : null}
          </div>
        <//>`;
    })}

    ${showAdd ? html`<${AddBooking} date=${date} farmers=${farmers.filter((x) => x.is_active)} onClose=${() => setShowAdd(false)} onDone=${() => { setShowAdd(false); load(); }} />` : null}
    ${usageFor ? html`<${UsageModal} booking=${usageFor} farmer=${fmap[usageFor.farmer_id]} onClose=${() => setUsageFor(null)} onDone=${() => { setUsageFor(null); load(); }} />` : null}`;
}

function AddBooking({ date, farmers, onClose, onDone }) {
  const [f, setF] = useState({ farmer: '', field: '', time: '', mins: '', notes: '' });
  const [fields, setFields] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setF((x) => ({ ...x, field: '' }));
    if (!f.farmer) return setFields([]);
    sb.from('fields').select('id,name').eq('farmer_id', f.farmer).eq('is_active', true).then(({ data }) => setFields(data || []));
  }, [f.farmer]);
  const submit = async (e) => {
    e.preventDefault();
    if (!f.farmer) return toast('किसान चुनें', 'err');
    const mins = f.mins ? parseInt(f.mins, 10) : null;
    if (f.mins && !(mins > 0 && mins <= 1440)) return toast('सही मिनट डालें', 'err');
    setBusy(true);
    const { error } = await sb.from('bookings').insert({
      farmer_id: f.farmer, field_id: f.field || null, booking_date: date, booking_time: f.time || null,
      expected_minutes: mins, filling_notes: f.notes.trim() || null, status: 'waiting',
    });
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('बुकिंग जुड़ गई');
    onDone();
  };
  return html`
    <${Modal} title=${'नई बुकिंग · ' + fmtDate(date)} onClose=${onClose}>
      <form onSubmit=${submit} class="space-y-3">
        <${Select} label="किसान" value=${f.farmer} onChange=${(e) => setF({ ...f, farmer: e.target.value })}>
          <option value="">-- किसान चुनें --</option>
          ${farmers.map((x) => html`<option key=${x.id} value=${x.id}>${x.full_name} (${x.mobile})</option>`)}
        <//>
        <${Select} label="खेत" value=${f.field} onChange=${(e) => setF({ ...f, field: e.target.value })}>
          <option value="">-- वैकल्पिक --</option>
          ${fields.map((x) => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}
        <//>
        <${Field} label="समय (वैकल्पिक)" type="time" value=${f.time} onChange=${(e) => setF({ ...f, time: e.target.value })} />
        <${Field} label="अनुमानित समय, मिनट (वैकल्पिक)" type="number" min="1" max="1440" value=${f.mins} onChange=${(e) => setF({ ...f, mins: e.target.value })} />
        <${TextArea} label="खेत भरने की जानकारी" maxLength="300" value=${f.notes} onChange=${(e) => setF({ ...f, notes: e.target.value })} />
        <${Btn} type="submit" full busy=${busy}>बुकिंग जोड़ें<//>
      </form>
    <//>`;
}

function UsageModal({ booking, farmer, onClose, onDone }) {
  const { rate, loading } = useSettings();
  const [q, setQ] = useState('');
  const [det, setDet] = useState(booking.filling_notes || '');
  const [busy, setBusy] = useState(false);
  const qty = Number(q);
  const submit = async (e) => {
    e.preventDefault();
    if (!(qty > 0) || qty > 100000) return toast('सही मात्रा डालें', 'err');
    setBusy(true);
    const { error } = await sb.from('water_usage').insert({ booking_id: booking.id, quantity: qty, filling_details: det.trim() || null });
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('उपयोग दर्ज हो गया, राशि अपने आप जुड़ गई');
    onDone();
  };
  return html`
    <${Modal} title=${`पानी का उपयोग · टोकन ${booking.token_no}`} onClose=${onClose}>
      <div class="text-sm mb-3">${farmer ? farmer.full_name : ''}</div>
      ${loading ? html`<${Spinner} />` : !rate ? html`
        <div class="rounded-xl bg-red-50 text-red-700 p-3 text-sm">पहले "सेटिंग" में जाकर पानी का रेट और इकाई तय करें।</div>` : html`
        <form onSubmit=${submit} class="space-y-3">
          <div class="rounded-xl bg-brand-soft p-3 text-sm">चालू रेट: <b>${inr(rate.rate)}</b> प्रति <b>${rate.unit_label_hi}</b></div>
          <${Field} label=${`मात्रा (${rate.unit_label_hi} में)`} type="number" inputMode="decimal" step="0.01" min="0.01" value=${q} onChange=${(e) => setQ(e.target.value)} required />
          <${TextArea} label="खेत भरने का विवरण" maxLength="300" value=${det} onChange=${(e) => setDet(e.target.value)} />
          <div class="rounded-xl bg-brand text-white p-3 text-center">
            <div class="text-xs opacity-80">कुल राशि</div><div class="text-3xl font-extrabold">${inr(qty > 0 ? Math.round(qty * Number(rate.rate) * 100) / 100 : 0)}</div>
          </div>
          <${Btn} type="submit" full busy=${busy}>सेव करें<//>
        </form>`}
    <//>`;
}

/* ---------------- किसान ---------------- */
function FarmersTab() {
  const { farmers, loading, reload } = useFarmers();
  const [bals, setBals] = useState({});
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [sel, setSel] = useState(null);

  const loadBals = useCallback(async () => {
    const { data } = await sb.from('farmer_balances').select('*');
    setBals(Object.fromEntries((data || []).map((b) => [b.farmer_id, b])));
  }, []);
  useEffect(() => { loadBals(); }, []);

  const s = search.trim().toLowerCase();
  const list = farmers.filter((x) => !s || x.full_name.toLowerCase().includes(s) || x.mobile.includes(s) || (x.village || '').toLowerCase().includes(s));

  return html`
    <div class="flex gap-2 items-end">
      <div class="flex-1"><${Field} label="खोजें (नाम / मोबाइल / गाँव)" value=${search} onChange=${(e) => setSearch(e.target.value)} /></div>
      <${Btn} onClick=${() => setShowAdd(true)}>+ नया<//>
    </div>
    <div class="text-xs text-slate-500">कुल किसान: ${farmers.length}</div>
    ${loading ? html`<${Spinner} />` : !list.length ? html`<${Empty}>कोई किसान नहीं मिला<//>` : list.map((x) => {
      const b = bals[x.id]; const due = b ? Number(b.total_charged) - Number(b.total_paid) : 0;
      return html`
        <button key=${x.id} onClick=${() => setSel(x)} class=${`w-full text-left bg-white rounded-2xl border border-blue-100 p-3 flex items-center gap-3 ${x.is_active ? '' : 'opacity-60'}`}>
          <div class="w-11 h-11 rounded-full bg-brand-soft text-brand font-bold flex items-center justify-center">${x.full_name.slice(0, 1)}</div>
          <div class="flex-1 min-w-0">
            <div class="font-semibold truncate">${x.full_name}${x.is_active ? '' : ' (बंद)'}</div>
            <div class="text-xs text-slate-500">${x.mobile}${x.village ? ' · ' + x.village : ''}</div>
          </div>
          <div class="text-right"><div class="text-xs text-slate-500">${due >= 0 ? 'बकाया' : 'अग्रिम'}</div>
            <div class=${`font-bold ${due > 0 ? 'text-red-600' : 'text-green-700'}`}>${inr(Math.abs(due))}</div></div>
        </button>`;
    })}
    ${showAdd ? html`<${AddFarmer} onClose=${() => setShowAdd(false)} onDone=${() => { reload(); loadBals(); }} />` : null}
    ${sel ? html`<${FarmerDetail} farmer=${sel} bal=${bals[sel.id]} onClose=${() => setSel(null)} onChange=${() => { reload(); loadBals(); }} />` : null}`;
}

function AddFarmer({ onClose, onDone }) {
  const [f, setF] = useState({ name: '', mobile: '', pin: '', village: '' });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    const name = f.name.trim();
    if (name.length < 2 || name.length > 80) return toast('नाम 2 से 80 अक्षर का हो', 'err');
    if (!isValidMobile(f.mobile)) return toast('सही 10 अंकों का मोबाइल नंबर डालें', 'err');
    if (!isValidPin(f.pin)) return toast('PIN ठीक 6 अंकों का हो', 'err');
    setBusy(true);
    const { error } = await sb.rpc('admin_create_farmer', { p_name: name, p_mobile: f.mobile, p_pin: f.pin, p_village: f.village.trim() || null });
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('किसान का खाता बन गया');
    setCreated({ ...f, name });
    onDone();
  };
  return html`
    <${Modal} title="नया किसान जोड़ें" onClose=${onClose}>
      ${created ? html`
        <div class="space-y-3 text-center">
          <div class="text-4xl">✅</div>
          <div class="font-bold">${created.name} का खाता तैयार है</div>
          <div class="rounded-xl bg-brand-soft p-3 text-sm">मोबाइल: <b>${created.mobile}</b><br/>PIN: <b>${created.pin}</b></div>
          <${LinkBtn} href=${waLink(created.mobile, `नमस्ते ${created.name} जी, स्मार्ट ट्यूबवेल ऐप में आपका लॉगिन:\nमोबाइल: ${created.mobile}\nPIN: ${created.pin}\nऐप: ${location.origin}\nकृपया PIN किसी को न बताएँ।`)}>WhatsApp पर लॉगिन भेजें<//>
          <div><${Btn} kind="ghost" onClick=${onClose}>बंद करें<//></div>
        </div>` : html`
        <form onSubmit=${submit} class="space-y-3">
          <${Field} label="किसान का नाम" maxLength="80" value=${f.name} onChange=${(e) => setF({ ...f, name: e.target.value })} required />
          <${Field} label="मोबाइल नंबर" type="tel" inputMode="numeric" maxLength="10" value=${f.mobile} onChange=${(e) => setF({ ...f, mobile: e.target.value.replace(/\D/g, '') })} required />
          <${Field} label="PIN (6 अंक)" inputMode="numeric" maxLength="6" value=${f.pin} onChange=${(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} required hint="यह PIN किसान को बताना होगा" />
          <${Field} label="गाँव" maxLength="80" value=${f.village} onChange=${(e) => setF({ ...f, village: e.target.value })} />
          <${Btn} type="submit" full busy=${busy}>खाता बनाएँ<//>
        </form>`}
    <//>`;
}

function FarmerDetail({ farmer, bal, onClose, onChange }) {
  const { rate } = useSettings();
  const [name, setName] = useState(farmer.full_name);
  const [village, setVillage] = useState(farmer.village || '');
  const [pin, setPin] = useState('');
  const [fields, setFields] = useState([]);
  const [nf, setNf] = useState({ name: '', size: '', unit: '', notes: '' });
  const [active, setActive] = useState(farmer.is_active);
  const due = bal ? Number(bal.total_charged) - Number(bal.total_paid) : 0;

  const loadFields = useCallback(async () => {
    const { data } = await sb.from('fields').select('*').eq('farmer_id', farmer.id).eq('is_active', true).order('name');
    setFields(data || []);
  }, [farmer.id]);
  useEffect(() => { loadFields(); }, []);

  const save = async () => {
    if (name.trim().length < 2) return toast('नाम लिखें', 'err');
    const { error } = await sb.from('profiles').update({ full_name: name.trim(), village: village.trim() || null }).eq('id', farmer.id);
    if (error) return toast(dbError(error), 'err');
    toast('जानकारी सेव हो गई'); onChange();
  };
  const resetPin = async () => {
    if (!isValidPin(pin)) return toast('नया PIN ठीक 6 अंकों का हो', 'err');
    const { error } = await sb.rpc('admin_set_pin', { p_farmer: farmer.id, p_pin: pin });
    if (error) return toast(dbError(error), 'err');
    toast('PIN बदल गया। किसान को नया PIN बता दें।'); setPin('');
  };
  const toggleActive = async () => {
    const next = !active;
    if (!confirm(next ? 'खाता फिर से चालू करें?' : 'खाता बंद करें? (पुराना रिकॉर्ड सुरक्षित रहेगा)')) return;
    const { error } = await sb.rpc('admin_set_active', { p_id: farmer.id, p_active: next });
    if (error) return toast(dbError(error), 'err');
    setActive(next); toast(next ? 'खाता चालू' : 'खाता बंद'); onChange();
  };
  const addField = async (e) => {
    e.preventDefault();
    const n = nf.name.trim();
    const size = nf.size ? Number(nf.size) : null;
    if (!n) return toast('खेत का नाम लिखें', 'err');
    if (nf.size && !(size > 0)) return toast('सही क्षेत्रफल डालें', 'err');
    const { error } = await sb.from('fields').insert({
      farmer_id: farmer.id, name: n, village: village.trim() || null, area_size: size,
      area_unit: nf.unit.trim() || null, notes: nf.notes.trim() || null,
    });
    if (error) return toast(dbError(error), 'err');
    setNf({ name: '', size: '', unit: '', notes: '' }); loadFields(); toast('खेत जुड़ गया');
  };
  const hideField = async (fl) => {
    if (!confirm(`खेत "${fl.name}" हटाएँ?`)) return;
    const { error } = await sb.from('fields').update({ is_active: false }).eq('id', fl.id);
    if (error) return toast(dbError(error), 'err');
    loadFields();
  };
  const remindMsg = `नमस्ते ${farmer.full_name} जी, आपका ट्यूबवेल का बकाया ${inr(due)} है। कृपया भुगतान करें।`;
  const sendReminder = async () => {
    const { error } = await sb.from('notifications').insert({ user_id: farmer.id, type: 'reminder', title: 'भुगतान याद दिलाना', body: remindMsg });
    if (error) toast(dbError(error), 'err'); else toast('ऐप में याद दिलाना भेज दिया');
  };

  return html`
    <${Modal} wide title=${farmer.full_name} onClose=${onClose}>
      <div class="space-y-4">
        <div class="grid grid-cols-2 gap-2">
          <${Stat} label=${due >= 0 ? 'बकाया' : 'अग्रिम'} value=${inr(Math.abs(due))} tone=${due > 0 ? 'text-red-600' : 'text-green-700'} />
          <${Stat} label="कुल पानी" value=${num(bal ? bal.total_quantity : 0) + (rate ? ' ' + rate.unit_label_hi : '')} />
        </div>
        ${due > 0 ? html`<div class="flex gap-2 flex-wrap">
          <${LinkBtn} small href=${waLink(farmer.mobile, remindMsg)} onClick=${sendReminder}>बकाया याद दिलाएँ (WhatsApp)<//></div>` : null}

        <div class="space-y-2">
          <div class="font-semibold">जानकारी बदलें</div>
          <${Field} label="नाम" value=${name} maxLength="80" onChange=${(e) => setName(e.target.value)} />
          <${Field} label="गाँव" value=${village} maxLength="80" onChange=${(e) => setVillage(e.target.value)} />
          <div class="text-xs text-slate-500">मोबाइल: ${farmer.mobile} (बदलने के लिए नया खाता बनाएँ)</div>
          <${Btn} small onClick=${save}>सेव करें<//>
        </div>

        <div class="space-y-2">
          <div class="font-semibold">PIN बदलें</div>
          <div class="flex gap-2 items-end"><div class="flex-1"><${Field} label="नया PIN (6 अंक)" inputMode="numeric" maxLength="6" value=${pin} onChange=${(e) => setPin(e.target.value.replace(/\D/g, ''))} /></div>
            <${Btn} small kind="outline" onClick=${resetPin}>बदलें<//></div>
        </div>

        <div class="space-y-2">
          <div class="font-semibold">खेत</div>
          ${!fields.length ? html`<div class="text-sm text-slate-500">कोई खेत नहीं जुड़ा</div>` : fields.map((fl) => html`
            <div key=${fl.id} class="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
              <div>${fl.name}${fl.area_size ? ` · ${fl.area_size} ${fl.area_unit || ''}` : ''}${fl.notes ? html`<div class="text-xs text-slate-500">${fl.notes}</div>` : null}</div>
              <button class="text-red-600 text-xs underline" onClick=${() => hideField(fl)}>हटाएँ</button>
            </div>`)}
          <form onSubmit=${addField} class="grid grid-cols-2 gap-2">
            <div class="col-span-2"><${Field} label="नया खेत (नाम)" maxLength="80" value=${nf.name} onChange=${(e) => setNf({ ...nf, name: e.target.value })} /></div>
            <${Field} label="क्षेत्रफल" type="number" step="0.01" min="0" value=${nf.size} onChange=${(e) => setNf({ ...nf, size: e.target.value })} />
            <${Field} label="इकाई (बीघा/एकड़)" maxLength="20" value=${nf.unit} onChange=${(e) => setNf({ ...nf, unit: e.target.value })} />
            <div class="col-span-2"><${Btn} small kind="outline" type="submit">खेत जोड़ें<//></div>
          </form>
        </div>

        <div><div class="font-semibold mb-2">पूरा हिसाब</div>
          <${Statement} farmerId=${farmer.id} farmerName=${farmer.full_name} unitLabel=${rate ? rate.unit_label_hi : ''} /></div>

        <div class="pt-2 border-t">
          <${Btn} small kind=${active ? 'danger' : 'green'} onClick=${toggleActive}>${active ? 'खाता बंद करें' : 'खाता फिर चालू करें'}<//>
        </div>
      </div>
    <//>`;
}
