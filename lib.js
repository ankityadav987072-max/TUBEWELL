// lib.js - ज़रूरी छोटे औज़ार: Supabase कनेक्शन, तारीख/रुपये का फॉर्मेट, जाँच (validation)
const cfg = window.APP_CONFIG || {};
export const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
  /^https:\/\/.+\.supabase\.co\/?$/.test(cfg.SUPABASE_URL.trim()) && cfg.SUPABASE_ANON_KEY.length > 40);

export const sb = configured
  ? window.supabase.createClient(cfg.SUPABASE_URL.trim(), cfg.SUPABASE_ANON_KEY.trim())
  : null;

// htm को React से जोड़ना (class -> className)
const h = (type, props, ...children) => {
  if (props && 'class' in props) {
    props = { ...props, className: props.class };
    delete props.class;
  }
  return React.createElement(type, props, ...children);
};
export const html = window.htm.bind(h);
export const { useState, useEffect, useRef, useCallback, useMemo, Fragment } = React;

export const EMAIL_DOMAIN = 'tubewell.app';
export const mobileToEmail = (m) => `${m}@${EMAIL_DOMAIN}`;
export const isValidMobile = (m) => /^[6-9][0-9]{9}$/.test(m);
export const isValidPin = (p) => /^[0-9]{6}$/.test(p);

export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD (फोन की तारीख)
export const fmtDate = (d) => {
  if (!d) return '';
  const s = String(d).slice(0, 10).split('-');
  return s.length === 3 ? `${s[2]}-${s[1]}-${s[0]}` : String(d);
};
export const fmtDateTime = (d) => {
  if (!d) return '';
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '');

export const waitText = (m) => {
  m = Math.max(0, Math.round(m || 0));
  if (m === 0) return 'अभी';
  if (m < 60) return `लगभग ${m} मिनट`;
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `लगभग ${hh} घंटा ${mm} मिनट` : `लगभग ${hh} घंटा`;
};

export const BOOKING_STATUS = {
  waiting: 'प्रतीक्षा में', in_progress: 'चालू', completed: 'पूरा', cancelled: 'रद्द',
};
export const PAY_STATUS = { pending: 'जाँच बाकी', verified: 'सत्यापित', rejected: 'अस्वीकृत' };
export const PAY_KIND = { advance: 'अग्रिम', payment: 'भुगतान' };

export const waLink = (mobile, text) =>
  `https://wa.me/${mobile ? '91' + mobile : ''}?text=${encodeURIComponent(text)}`;

// डेटाबेस की गलती को आसान हिंदी में
export function dbError(e) {
  const m = (e && (e.message || e.details)) || String(e || '');
  if (m.includes('uniq_txn_ref')) return 'यह ट्रांजैक्शन नंबर पहले से दर्ज है';
  if (m.includes('one_running_per_day')) return 'पहले चालू टोकन को पूरा या रद्द करें';
  if (m.includes('one_active_rate')) return 'रेट सेव नहीं हो सका, दोबारा कोशिश करें';
  if (m.includes('row-level security')) return 'आपको यह काम करने की अनुमति नहीं है';
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'इंटरनेट चेक करें और दोबारा कोशिश करें';
  return m;
}

export function toast(msg, type = 'ok') {
  window.dispatchEvent(new CustomEvent('tw-toast', { detail: { msg, type, id: Math.random() } }));
}

// 1000 से ज़्यादा पंक्तियाँ भी लाने के लिए
export async function fetchAll(make) {
  let all = [], from = 0;
  for (;;) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    all = all.concat(data || []);
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return all;
}

export function downloadCSV(filename, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
