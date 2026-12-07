// ui.js - बार-बार इस्तेमाल होने वाले डिज़ाइन के टुकड़े (बटन, कार्ड, फॉर्म, पॉपअप)
import { html, useState, useEffect, BOOKING_STATUS, PAY_STATUS } from './lib.js';

export const Btn = ({ kind = 'primary', small, busy, disabled, full, children, ...rest }) => {
  const kinds = {
    primary: 'bg-brand text-white hover:bg-brand-dark',
    outline: 'border border-brand text-brand bg-white hover:bg-brand-soft',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    green: 'bg-green-600 text-white hover:bg-green-700',
    ghost: 'text-brand hover:bg-brand-soft',
    light: 'bg-white text-brand hover:bg-brand-soft',
  };
  const cls = `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed ${
    small ? 'px-3 py-2 text-sm' : 'px-4 py-3 text-base'} ${full ? 'w-full' : ''} ${kinds[kind]}`;
  return html`<button class=${cls} disabled=${disabled || busy} ...${rest}>${busy ? 'कृपया रुकें...' : children}</button>`;
};

export const LinkBtn = ({ kind = 'green', small, children, ...rest }) => {
  const kinds = { green: 'bg-green-600 text-white hover:bg-green-700', outline: 'border border-brand text-brand bg-white' };
  return html`<a target="_blank" rel="noopener noreferrer"
    class=${`inline-flex items-center justify-center gap-2 rounded-xl font-semibold ${small ? 'px-3 py-2 text-sm' : 'px-4 py-3'} ${kinds[kind]}`}
    ...${rest}>${children}</a>`;
};

export const Card = ({ cls = '', children, ...rest }) =>
  html`<div class=${`bg-white rounded-2xl border border-blue-100 shadow-sm p-4 ${cls}`} ...${rest}>${children}</div>`;

export const H = ({ children, right }) => html`
  <div class="flex items-center justify-between mb-2 mt-1">
    <h2 class="text-lg font-bold text-ink">${children}</h2>${right || null}
  </div>`;

const inputCls = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-brand';

export const Field = ({ label, hint, ...props }) => html`
  <label class="block">
    <span class="text-sm font-medium text-slate-700">${label}</span>
    <input class=${inputCls} ...${props} />
    ${hint ? html`<span class="text-xs text-slate-500">${hint}</span>` : null}
  </label>`;

export const TextArea = ({ label, ...props }) => html`
  <label class="block">
    <span class="text-sm font-medium text-slate-700">${label}</span>
    <textarea rows="3" class=${inputCls} ...${props}></textarea>
  </label>`;

export const Select = ({ label, children, ...props }) => html`
  <label class="block">
    <span class="text-sm font-medium text-slate-700">${label}</span>
    <select class=${inputCls} ...${props}>${children}</select>
  </label>`;

const BADGE = {
  waiting: 'bg-amber-100 text-amber-800', in_progress: 'bg-cyan-100 text-cyan-800',
  completed: 'bg-green-100 text-green-800', cancelled: 'bg-slate-200 text-slate-600',
  pending: 'bg-amber-100 text-amber-800', verified: 'bg-green-100 text-green-800', rejected: 'bg-red-100 text-red-700',
};
export const Badge = ({ status, kind = 'booking' }) => html`
  <span class=${`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[status] || 'bg-slate-100'}`}>
    ${(kind === 'booking' ? BOOKING_STATUS : PAY_STATUS)[status] || status}
  </span>`;

export const Spinner = () => html`<div class="py-10 text-center text-brand">लोड हो रहा है...</div>`;
export const Empty = ({ children }) => html`<div class="py-8 text-center text-slate-500 text-sm">${children}</div>`;

export const Stat = ({ label, value, tone = 'text-ink', sub }) => html`
  <div class="bg-white rounded-2xl border border-blue-100 p-3">
    <div class="text-xs text-slate-500">${label}</div>
    <div class=${`text-xl font-extrabold mt-0.5 ${tone}`}>${value}</div>
    ${sub ? html`<div class="text-xs text-slate-500 mt-0.5">${sub}</div>` : null}
  </div>`;

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return html`
    <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 no-print-bg" onClick=${(e) => e.target === e.currentTarget && onClose()}>
      <div class=${`tab-in bg-white w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5`}>
        <div class="flex items-start justify-between mb-3 no-print">
          <h3 class="text-lg font-bold">${title}</h3>
          <button onClick=${onClose} class="text-2xl leading-none px-2 text-slate-500" aria-label="बंद करें">×</button>
        </div>
        ${children}
      </div>
    </div>`;
}

export function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const on = (e) => {
      const t = e.detail;
      setItems((a) => [...a, t]);
      setTimeout(() => setItems((a) => a.filter((x) => x.id !== t.id)), 4500);
    };
    window.addEventListener('tw-toast', on);
    return () => window.removeEventListener('tw-toast', on);
  }, []);
  return html`
    <div class="fixed top-3 inset-x-0 z-[60] flex flex-col items-center gap-2 px-3 pointer-events-none no-print">
      ${items.map((t) => html`
        <div key=${t.id} class=${`tab-in pointer-events-auto max-w-md w-full rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
          t.type === 'err' ? 'bg-red-600 text-white' : 'bg-ink text-white'}`}>${t.msg}</div>`)}
    </div>`;
}

export function Shell({ title, subtitle, tabs, tab, setTab, onLogout, children }) {
  return html`
    <div class="min-h-screen pb-24">
      <header class="no-print bg-brand text-white px-4 pt-4 pb-5 rounded-b-3xl">
        <div class="max-w-3xl mx-auto flex items-center justify-between">
          <div>
            <div class="text-xs opacity-80">💧 स्मार्ट ट्यूबवेल</div>
            <div class="text-lg font-bold leading-tight">${title}</div>
            <div class="text-xs opacity-80">${subtitle}</div>
          </div>
          <button onClick=${onLogout} class="rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-sm font-semibold">लॉगआउट</button>
        </div>
      </header>
      <main class="max-w-3xl mx-auto px-3 -mt-3">
        <div key=${tab} class="tab-in space-y-3">${children}</div>
      </main>
      <nav class="no-print fixed bottom-0 inset-x-0 z-40 bg-white border-t border-blue-100" style=${{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div class="max-w-3xl mx-auto grid" style=${{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))` }}>
          ${tabs.map((t) => html`
            <button key=${t.id} onClick=${() => setTab(t.id)}
              class=${`relative py-2.5 flex flex-col items-center text-xs font-semibold transition ${tab === t.id ? 'text-brand' : 'text-slate-500'}`}>
              <span class="text-xl leading-none">${t.icon}</span>
              <span class="mt-0.5">${t.label}</span>
              ${t.badge ? html`<span class="absolute top-1 right-[22%] min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center">${t.badge}</span>` : null}
              ${tab === t.id ? html`<span class="absolute top-0 h-1 w-8 rounded-b bg-brand"></span>` : null}
            </button>`)}
        </div>
      </nav>
    </div>`;
}
