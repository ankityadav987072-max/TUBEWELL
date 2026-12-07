// farmer.js - किसान का पूरा ऐप: होम, बुकिंग, भुगतान, हिसाब, सूचना
import { sb, html, useState, useEffect, useCallback, inr, num, todayStr, fmtDate, fmtTime, waitText, waLink,
  toast, dbError, PAY_KIND } from './lib.js';
import { Btn, LinkBtn, Card, H, Field, TextArea, Select, Badge, Spinner, Empty, Stat, Shell } from './ui.js';
import { useQueue, useSettings } from './data.js';
import { TokenHero, QueueList } from './queue.js';
import { ReceiptModal, Statement } from './shared.js';

export default function FarmerApp({ profile, onLogout }) {
  const [tab, setTab] = useState('home');
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(async () => {
    const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id).eq('is_read', false);
    setUnread(count || 0);
  }, [profile.id]);

  useEffect(() => {
    loadUnread();
    const ch = sb.channel('notif-' + profile.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        (p) => { toast(`${p.new.title}: ${p.new.body}`); loadUnread(); })
      .subscribe();
    const t = setInterval(loadUnread, 30000);
    return () => { clearInterval(t); sb.removeChannel(ch); };
  }, [profile.id]);

  const tabs = [
    { id: 'home', icon: '🏠', label: 'होम' },
    { id: 'book', icon: '📅', label: 'बुकिंग' },
    { id: 'pay', icon: '💳', label: 'भुगतान' },
    { id: 'hisab', icon: '📒', label: 'हिसाब' },
    { id: 'notif', icon: '🔔', label: 'सूचना', badge: unread || null },
  ];
  return html`
    <${Shell} title=${'नमस्ते, ' + profile.full_name} subtitle=${profile.village ? 'गाँव: ' + profile.village : 'किसान'}
      tabs=${tabs} tab=${tab} setTab=${setTab} onLogout=${onLogout}>
      ${tab === 'home' ? html`<${Home} profile=${profile} go=${setTab} />` : null}
      ${tab === 'book' ? html`<${Book} profile=${profile} />` : null}
      ${tab === 'pay' ? html`<${Pay} profile=${profile} />` : null}
      ${tab === 'hisab' ? html`<${Hisab} profile=${profile} />` : null}
      ${tab === 'notif' ? html`<${Notifs} profile=${profile} onRead=${() => setUnread(0)} />` : null}
    <//>`;
}

function Home({ profile, go }) {
  const today = todayStr();
  const { rows, loading } = useQueue(today);
  const { rate } = useSettings();
  const [bal, setBal] = useState(null);
  const [pays, setPays] = useState([]);
  const [upcoming, setUpcoming] = useState([]);

  const load = useCallback(async () => {
    const [b, p, u] = await Promise.all([
      sb.from('farmer_balances').select('*').eq('farmer_id', profile.id).maybeSingle(),
      sb.from('payments').select('*').eq('farmer_id', profile.id).order('created_at', { ascending: false }).limit(5),
      sb.from('bookings').select('*').eq('farmer_id', profile.id).gte('booking_date', today).neq('status', 'cancelled')
        .order('booking_date').order('token_no').limit(5),
    ]);
    setBal(b.data || { total_charged: 0, total_paid: 0, total_quantity: 0 });
    setPays(p.data || []);
    setUpcoming(u.data || []);
  }, [profile.id]);
  useEffect(() => { load(); }, []);

  const mine = rows.find((r) => r.is_mine && (r.status === 'waiting' || r.status === 'in_progress'));
  const due = bal ? Number(bal.total_charged) - Number(bal.total_paid) : 0;

  return html`
    <${TokenHero} rows=${rows} loading=${loading} dateLabel=${'आज ' + fmtDate(today)} />

    <${Card}>
      <div class="text-sm font-semibold text-slate-600 mb-2">आपकी आज की बुकिंग</div>
      ${!mine ? html`
        <div class="text-slate-600 text-sm">आज आपकी कोई चालू बुकिंग नहीं है।</div>
        <div class="mt-3"><${Btn} onClick=${() => go('book')}>नई बुकिंग करें<//></div>` :
      mine.status === 'in_progress' ? html`
        <div class="flex items-center gap-4">
          <div class="text-5xl font-extrabold text-aqua">${mine.token_no}</div>
          <div><div class="font-bold text-lg">आपकी बारी चल रही है ✅</div><div class="text-sm text-slate-600">कृपया खेत पर पानी का काम देखें।</div></div>
        </div>` : html`
        <div class="flex items-center gap-4">
          <div class="text-5xl font-extrabold text-brand">${mine.token_no}</div>
          <div class="text-sm">
            <div>आपसे पहले: <b>${Math.max(0, mine.position_no - 1)}</b> किसान</div>
            <div>अनुमानित इंतज़ार: <b>${waitText(mine.wait_minutes)}</b></div>
          </div>
        </div>
        <div class="mt-3"><${LinkBtn} small href=${waLink('', `मेरा ट्यूबवेल टोकन नंबर ${mine.token_no} है (${fmtDate(today)})। आगे ${Math.max(0, mine.position_no - 1)} किसान हैं।`)}>WhatsApp पर शेयर करें<//></div>`}
    <//>

    ${!bal ? html`<${Spinner} />` : html`
      <div class="grid grid-cols-2 gap-2">
        <${Stat} label="कुल पानी का उपयोग" value=${num(bal.total_quantity) + (rate ? ' ' + rate.unit_label_hi : '')} />
        <${Stat} label="कुल जमा राशि" value=${inr(bal.total_paid)} tone="text-green-700" />
        <${Stat} label=${due >= 0 ? 'बकाया राशि' : 'अग्रिम बचा'} value=${inr(Math.abs(due))} tone=${due > 0 ? 'text-red-600' : 'text-green-700'} />
        <${Stat} label="कुल खर्च" value=${inr(bal.total_charged)} />
      </div>
      ${due > 0 ? html`<${Btn} full onClick=${() => go('pay')}>बकाया ${inr(due)} चुकाएँ<//>` : null}`}

    <${H}>आगे की बुकिंग<//>
    ${!upcoming.length ? html`<${Empty}>कोई आगे की बुकिंग नहीं<//>` : upcoming.map((b) => html`
      <${Card} key=${b.id} cls="flex items-center gap-3">
        <div class="w-11 h-11 rounded-full bg-brand-soft text-brand font-extrabold flex items-center justify-center">${b.token_no}</div>
        <div class="flex-1"><div class="font-semibold">${fmtDate(b.booking_date)} ${fmtTime(b.booking_time)}</div></div>
        <${Badge} status=${b.status} />
      <//>`)}

    <${H}>पिछले लेन-देन<//>
    ${!pays.length ? html`<${Empty}>अभी कोई भुगतान दर्ज नहीं<//>` : pays.map((p) => html`
      <${Card} key=${p.id} cls="flex items-center justify-between">
        <div><div class="font-bold">${inr(p.amount)}</div><div class="text-xs text-slate-500">${PAY_KIND[p.kind]} · ${fmtDate(p.paid_on)}</div></div>
        <${Badge} kind="pay" status=${p.status} />
      <//>`)}

    <${H}>आज की लाइव कतार<//>
    <${QueueList} rows=${rows} />`;
}

function Book({ profile }) {
  const [fields, setFields] = useState([]);
  const [list, setList] = useState(null);
  const [f, setF] = useState({ date: todayStr(), time: '', field: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      sb.from('fields').select('*').eq('farmer_id', profile.id).eq('is_active', true).order('name'),
      sb.from('bookings').select('*').eq('farmer_id', profile.id).order('booking_date', { ascending: false })
        .order('token_no', { ascending: false }).limit(40),
    ]);
    setFields(a.data || []);
    setList(b.data || []);
  }, [profile.id]);
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!f.date || f.date < todayStr()) return toast('आज या आगे की तारीख चुनें', 'err');
    if (f.notes.length > 300) return toast('जानकारी 300 अक्षर से छोटी रखें', 'err');
    if ((list || []).some((b) => b.booking_date === f.date && (b.status === 'waiting' || b.status === 'in_progress')))
      return toast('इस तारीख की आपकी बुकिंग पहले से है', 'err');
    setBusy(true);
    const { data, error } = await sb.from('bookings').insert({
      farmer_id: profile.id, field_id: f.field || null, booking_date: f.date,
      booking_time: f.time || null, filling_notes: f.notes.trim() || null,
    }).select().single();
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    setDone(data);
    setF({ ...f, notes: '' });
    toast(`बुकिंग हो गई! आपका टोकन नंबर ${data.token_no}`);
    load();
  };

  const cancel = async (b) => {
    if (!confirm(`टोकन ${b.token_no} रद्द करें?`)) return;
    const { error } = await sb.from('bookings').update({ status: 'cancelled', cancel_reason: 'किसान ने रद्द किया' }).eq('id', b.id);
    if (error) return toast(dbError(error), 'err');
    toast('बुकिंग रद्द हो गई');
    load();
  };

  return html`
    <${Card}>
      <${H}>नई बुकिंग<//>
      <form onSubmit=${submit} class="space-y-3">
        <${Field} label="तारीख" type="date" min=${todayStr()} value=${f.date} onChange=${(e) => setF({ ...f, date: e.target.value })} required />
        <${Field} label="समय (चाहें तो)" type="time" value=${f.time} onChange=${(e) => setF({ ...f, time: e.target.value })} />
        <${Select} label="खेत चुनें" value=${f.field} onChange=${(e) => setF({ ...f, field: e.target.value })}>
          <option value="">-- खेत चुनें (वैकल्पिक) --</option>
          ${fields.map((x) => html`<option key=${x.id} value=${x.id}>${x.name}${x.village ? ' (' + x.village + ')' : ''}</option>`)}
        <//>
        <${TextArea} label="खेत भरने की जानकारी (फसल, क्षेत्र आदि)" maxLength="300" value=${f.notes}
          onChange=${(e) => setF({ ...f, notes: e.target.value })} placeholder="जैसे: गेहूँ की पहली सिंचाई" />
        <${Btn} type="submit" full busy=${busy}>बुकिंग पक्की करें<//>
      </form>
      ${done ? html`
        <div class="mt-4 rounded-2xl bg-brand-soft p-4 text-center">
          <div class="text-sm text-slate-600">आपका टोकन नंबर</div>
          <div class="text-5xl font-extrabold text-brand">${done.token_no}</div>
          <div class="text-sm mt-1">${fmtDate(done.booking_date)}</div>
          <div class="mt-3"><${LinkBtn} small href=${waLink('', `मेरी ट्यूबवेल बुकिंग पक्की: टोकन ${done.token_no}, तारीख ${fmtDate(done.booking_date)}`)}>WhatsApp पर शेयर करें<//></div>
        </div>` : null}
    <//>

    <${H}>मेरी बुकिंग<//>
    ${!list ? html`<${Spinner} />` : !list.length ? html`<${Empty}>अभी कोई बुकिंग नहीं<//>` : list.map((b) => html`
      <${Card} key=${b.id} cls="flex items-center gap-3">
        <div class="w-11 h-11 rounded-full bg-brand-soft text-brand font-extrabold flex items-center justify-center">${b.token_no}</div>
        <div class="flex-1 min-w-0">
          <div class="font-semibold">${fmtDate(b.booking_date)} ${fmtTime(b.booking_time)}</div>
          ${b.filling_notes ? html`<div class="text-xs text-slate-500 truncate">${b.filling_notes}</div>` : null}
        </div>
        <div class="text-right space-y-1">
          <${Badge} status=${b.status} />
          ${b.status === 'waiting' ? html`<div><button class="text-xs text-red-600 underline" onClick=${() => cancel(b)}>रद्द करें</button></div>` : null}
        </div>
      <//>`)}`;
}

function Pay({ profile }) {
  const { settings, qrUrl } = useSettings();
  const [bal, setBal] = useState(null);
  const [list, setList] = useState(null);
  const [f, setF] = useState({ amount: '', txn: '', date: todayStr(), kind: 'payment' });
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const load = useCallback(async () => {
    const [b, p] = await Promise.all([
      sb.from('farmer_balances').select('*').eq('farmer_id', profile.id).maybeSingle(),
      sb.from('payments').select('*').eq('farmer_id', profile.id).order('created_at', { ascending: false }).limit(50),
    ]);
    setBal(b.data);
    setList(p.data || []);
  }, [profile.id]);
  useEffect(() => { load(); }, []);

  const due = bal ? Number(bal.total_charged) - Number(bal.total_paid) : 0;
  const upiLink = settings && settings.upi_id
    ? `upi://pay?pa=${encodeURIComponent(settings.upi_id)}&pn=${encodeURIComponent(settings.owner_name)}&cu=INR${due > 0 ? '&am=' + due.toFixed(2) : ''}&tn=${encodeURIComponent('ट्यूबवेल')}` : null;

  const submit = async (e) => {
    e.preventDefault();
    const amount = Number(f.amount);
    const txn = f.txn.trim();
    if (!(amount > 0) || amount > 1000000) return toast('सही राशि डालें', 'err');
    if (!/^[A-Za-z0-9]{6,40}$/.test(txn)) return toast('ट्रांजैक्शन नंबर 6 से 40 अक्षर/अंक का होना चाहिए', 'err');
    if (!f.date || f.date > todayStr()) return toast('भुगतान की सही तारीख चुनें', 'err');
    setBusy(true);
    const { error } = await sb.from('payments').insert({
      farmer_id: profile.id, amount, kind: f.kind, method: 'upi', txn_ref: txn, paid_on: f.date, status: 'pending',
    });
    setBusy(false);
    if (error) return toast(dbError(error), 'err');
    toast('भुगतान दर्ज हुआ। मालिक की जाँच के बाद रसीद मिलेगी।');
    setF({ amount: '', txn: '', date: todayStr(), kind: 'payment' });
    load();
  };

  return html`
    <${Card} cls="text-center">
      <div class="text-sm text-slate-500">${due >= 0 ? 'बकाया राशि' : 'अग्रिम बचा'}</div>
      <div class=${`text-4xl font-extrabold ${due > 0 ? 'text-red-600' : 'text-green-700'}`}>${inr(Math.abs(due))}</div>
    <//>

    <${Card}>
      <${H}>UPI से भुगतान करें<//>
      ${!settings || (!qrUrl && !settings.upi_id) ? html`<${Empty}>मालिक ने अभी UPI जानकारी नहीं डाली है<//>` : html`
        ${qrUrl ? html`<img src=${qrUrl} alt="UPI QR" class="mx-auto w-56 max-w-full rounded-2xl border border-blue-100 p-2 bg-white" />` : null}
        ${settings.upi_id ? html`
          <div class="text-center mt-2">
            <div class="text-xs text-slate-500">UPI ID</div>
            <div class="font-bold break-all">${settings.upi_id}</div>
            <button class="text-xs text-brand underline" onClick=${() => { navigator.clipboard && navigator.clipboard.writeText(settings.upi_id); toast('UPI ID कॉपी हो गई'); }}>कॉपी करें</button>
          </div>` : null}
        ${upiLink ? html`<div class="mt-3 text-center"><${LinkBtn} kind="outline" href=${upiLink}>UPI ऐप खोलें<//></div>` : null}`}
      <ol class="mt-4 text-sm text-slate-700 list-decimal pl-5 space-y-1">
        <li>QR स्कैन करें या UPI ID पर रकम भेजें।</li>
        <li>भुगतान होने पर अपने UPI ऐप में <b>ट्रांजैक्शन नंबर (UTR)</b> देखें।</li>
        <li>नीचे रकम और वह नंबर भरकर भेजें।</li>
        <li>मालिक की जाँच के बाद ही भुगतान स्वीकार होगा और रसीद मिलेगी।</li>
      </ol>
      ${settings && settings.payment_note_hi ? html`<div class="mt-2 text-xs text-slate-500">${settings.payment_note_hi}</div>` : null}
    <//>

    <${Card}>
      <${H}>भुगतान की जानकारी भेजें<//>
      <form onSubmit=${submit} class="space-y-3">
        <${Select} label="प्रकार" value=${f.kind} onChange=${(e) => setF({ ...f, kind: e.target.value })}>
          <option value="payment">भुगतान (बकाया चुकाना)</option><option value="advance">अग्रिम (पहले से जमा)</option>
        <//>
        <${Field} label="राशि (₹)" type="number" inputMode="decimal" min="1" step="0.01" value=${f.amount} onChange=${(e) => setF({ ...f, amount: e.target.value })} required />
        <${Field} label="ट्रांजैक्शन नंबर (UTR)" maxLength="40" value=${f.txn} onChange=${(e) => setF({ ...f, txn: e.target.value })} required />
        <${Field} label="भुगतान की तारीख" type="date" max=${todayStr()} value=${f.date} onChange=${(e) => setF({ ...f, date: e.target.value })} required />
        <${Btn} type="submit" full busy=${busy}>जाँच के लिए भेजें<//>
      </form>
    <//>

    <${H}>मेरे भुगतान<//>
    ${!list ? html`<${Spinner} />` : !list.length ? html`<${Empty}>अभी कोई भुगतान नहीं<//>` : list.map((p) => html`
      <${Card} key=${p.id}>
        <div class="flex items-center justify-between">
          <div><div class="font-bold text-lg">${inr(p.amount)}</div>
            <div class="text-xs text-slate-500">${PAY_KIND[p.kind]} · ${fmtDate(p.paid_on)} · ${p.txn_ref || ''}</div></div>
          <${Badge} kind="pay" status=${p.status} />
        </div>
        ${p.status === 'rejected' && p.reject_reason ? html`<div class="text-xs text-red-600 mt-1">कारण: ${p.reject_reason}</div>` : null}
        ${p.status === 'verified' ? html`<div class="mt-2"><${Btn} small kind="outline" onClick=${() => setReceipt(p.id)}>रसीद देखें<//></div>` : null}
      <//>`)}
    ${receipt ? html`<${ReceiptModal} paymentId=${receipt} onClose=${() => setReceipt(null)} />` : null}`;
}

function Hisab({ profile }) {
  const { rate } = useSettings();
  return html`<${Card}><${H}>मेरा पूरा हिसाब<//><${Statement} farmerId=${profile.id} unitLabel=${rate ? rate.unit_label_hi : ''} /><//>`;
}

function Notifs({ profile, onRead }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    (async () => {
      const { data } = await sb.from('notifications').select('*').eq('user_id', profile.id)
        .order('created_at', { ascending: false }).limit(60);
      setList(data || []);
      await sb.from('notifications').update({ is_read: true }).eq('user_id', profile.id).eq('is_read', false);
      onRead();
    })();
  }, []);
  const icon = { booking: '📅', token: '🎫', queue: '🚜', payment: '💳', reminder: '⏰', completed: '✅' };
  if (!list) return html`<${Spinner} />`;
  return html`
    <${H}>सूचनाएँ<//>
    ${!list.length ? html`<${Empty}>अभी कोई सूचना नहीं<//>` : list.map((n) => html`
      <${Card} key=${n.id} cls=${`flex gap-3 ${n.is_read ? '' : 'border-brand bg-brand-soft'}`}>
        <div class="text-2xl">${icon[n.type] || '🔔'}</div>
        <div class="flex-1">
          <div class="font-semibold">${n.title}</div><div class="text-sm text-slate-700">${n.body}</div>
          <div class="text-xs text-slate-400 mt-1">${new Date(n.created_at).toLocaleString('en-IN')}</div>
        </div>
      <//>`)}
    <div class="text-xs text-slate-500 text-center">ऐप बंद होने पर फोन में अलर्ट नहीं आता। ऐप खोलकर यहाँ देखें।</div>`;
}
