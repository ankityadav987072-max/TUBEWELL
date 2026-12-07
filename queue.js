// queue.js - बड़ा टोकन नंबर और लाइव क्यू की सूची (किसान और एडमिन दोनों में)
import { html, waitText } from './lib.js';
import { Badge, Empty } from './ui.js';

export function TokenHero({ rows, loading, dateLabel }) {
  const running = rows.find((r) => r.status === 'in_progress');
  const waiting = rows.filter((r) => r.status === 'waiting').length;
  const done = rows.filter((r) => r.status === 'completed').length;
  return html`
    <div class="relative overflow-hidden rounded-3xl bg-brand text-white p-5 shadow-lg">
      <div class="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10"></div>
      <div class="relative flex items-center gap-5">
        <div class="relative w-32 h-32 shrink-0 flex items-center justify-center">
          ${running ? html`<span class="ring"></span><span class="ring r2"></span>` : null}
          <div class="relative w-32 h-32 rounded-full bg-white text-brand flex items-center justify-center">
            <span key=${running ? running.token_no : 'none'} class="num-flip text-6xl font-extrabold leading-none">${running ? running.token_no : '—'}</span>
          </div>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-sm font-semibold">
            ${running ? html`<span class="live-dot inline-block w-2.5 h-2.5 rounded-full bg-cyan-300"></span>` : null}
            अभी चल रहा टोकन
          </div>
          <div class="text-xs opacity-80 mt-0.5">${dateLabel}</div>
          <div class="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            <span class="bg-white/20 rounded-full px-3 py-1">प्रतीक्षा में: ${waiting}</span>
            <span class="bg-white/20 rounded-full px-3 py-1">पूरे हुए: ${done}</span>
          </div>
          ${!running && !loading ? html`<div class="text-xs opacity-90 mt-2">अभी कोई टोकन चालू नहीं है</div>` : null}
        </div>
      </div>
    </div>`;
}

export function QueueList({ rows }) {
  if (!rows.length) return html`<${Empty}>इस दिन कोई बुकिंग नहीं है<//>`;
  return html`
    <div class="space-y-2">
      ${rows.map((r) => html`
        <div key=${r.token_no} class=${`qrow flex items-center gap-3 rounded-2xl border p-3 bg-white ${
          r.is_mine ? 'border-brand bg-brand-soft' : 'border-blue-100'} ${r.status === 'in_progress' ? 'row-live' : ''} ${
          r.status === 'completed' ? 'opacity-60' : ''}`}>
          <div class=${`w-11 h-11 rounded-full flex items-center justify-center font-extrabold text-lg ${
            r.status === 'in_progress' ? 'bg-aqua text-white' : 'bg-brand-soft text-brand'}`}>${r.token_no}</div>
          <div class="flex-1 min-w-0">
            <div class="font-semibold truncate">${r.display_name}${r.is_mine ? ' (आप)' : ''}</div>
            ${r.status === 'waiting' ? html`<div class="text-xs text-slate-500">इंतज़ार: ${waitText(r.wait_minutes)}</div>` : null}
          </div>
          <${Badge} status=${r.status} />
        </div>`)}
    </div>`;
}
