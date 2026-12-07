// app.js - ऐप की शुरुआत: कॉन्फ़िग जाँच, लॉगिन, किसान/एडमिन में बाँटना
import { sb, html, useState, useEffect, configured, mobileToEmail, isValidMobile, isValidPin } from './lib.js';
import { Btn, Field, Card, Spinner, ToastHost } from './ui.js';
import FarmerApp from './farmer.js';
import AdminApp from './admin.js';

function SetupNeeded() {
  return html`
    <div class="min-h-screen flex items-center justify-center p-4">
      <${Card} cls="max-w-md">
        <div class="text-3xl mb-2">⚙️</div>
        <div class="text-lg font-bold mb-2">पहले सेटअप पूरा करें</div>
        <p class="text-sm text-slate-700">ऐप की फ़ोल्डर में <b>config.js</b> फाइल को Notepad में खोलें और अपना Supabase <b>Project URL</b> तथा <b>anon public key</b> डालें। फिर फ़ोल्डर दोबारा अपलोड करें।</p>
        <p class="text-xs text-slate-500 mt-2">URL ऐसा दिखता है: https://xxxxxxxx.supabase.co</p>
      <//>
    </div>`;
}

function Login({ onLogin }) {
  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!isValidMobile(mobile)) return setErr('सही 10 अंकों का मोबाइल नंबर डालें');
    if (!isValidPin(pin)) return setErr('PIN 6 अंकों का होना चाहिए');
    setBusy(true);
    const msg = await onLogin(mobile, pin);
    setBusy(false);
    if (msg) setErr(msg);
  };
  return html`
    <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-brand-soft to-mist">
      <div class="tab-in w-full max-w-sm bg-white rounded-3xl shadow-lg p-6 border border-blue-100">
        <div class="text-center mb-6">
          <div class="mx-auto w-16 h-16 rounded-2xl bg-brand text-white text-3xl flex items-center justify-center">💧</div>
          <h1 class="text-2xl font-extrabold text-brand mt-3">स्मार्ट ट्यूबवेल</h1>
          <p class="text-slate-500 text-sm mt-1">मोबाइल नंबर और PIN से लॉगिन करें</p>
        </div>
        <form onSubmit=${submit} class="space-y-4">
          <${Field} label="मोबाइल नंबर" type="tel" inputMode="numeric" maxLength="10" autoComplete="username"
            value=${mobile} onChange=${(e) => setMobile(e.target.value.replace(/\D/g, ''))} placeholder="10 अंकों का नंबर" />
          <${Field} label="PIN (6 अंक)" type="password" inputMode="numeric" maxLength="6" autoComplete="current-password"
            value=${pin} onChange=${(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
          ${err ? html`<div class="bg-red-50 text-red-600 text-sm rounded-xl px-4 py-2">${err}</div>` : null}
          <${Btn} type="submit" full busy=${busy}>लॉगिन करें<//>
        </form>
        <p class="text-xs text-slate-400 text-center mt-4">खाता केवल मालिक बनाते हैं। PIN भूल जाएँ तो मालिक से संपर्क करें।</p>
      </div>
    </div>`;
}

function Root() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (user) => {
    if (!user) { setProfile(null); return null; }
    const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error || !data || !data.is_active) {
      await sb.auth.signOut();
      setProfile(null);
      return 'यह खाता चालू नहीं है। मालिक से संपर्क करें।';
    }
    setProfile(data);
    return null;
  };

  useEffect(() => {
    sb.auth.getSession().then(async ({ data }) => {
      await loadProfile(data.session && data.session.user);
      setLoading(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') setProfile(null); });
    return () => sub.subscription.unsubscribe();
  }, []);

  const onLogin = async (mobile, pin) => {
    const { data, error } = await sb.auth.signInWithPassword({ email: mobileToEmail(mobile), password: pin });
    if (error) return 'मोबाइल नंबर या PIN गलत है';
    return await loadProfile(data.user);
  };
  const onLogout = async () => { await sb.auth.signOut(); setProfile(null); };

  if (loading) return html`<${Spinner} />`;
  if (!profile) return html`<${Login} onLogin=${onLogin} />`;
  return profile.role === 'admin'
    ? html`<${AdminApp} profile=${profile} onLogout=${onLogout} />`
    : html`<${FarmerApp} profile=${profile} onLogout=${onLogout} />`;
}

const App = () => html`<${ToastHost} />${configured ? html`<${Root} />` : html`<${SetupNeeded} />`}`;
ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
