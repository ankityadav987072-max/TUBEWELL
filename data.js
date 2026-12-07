// data.js - डेटा लाने वाले हुक: लाइव क्यू, सेटिंग/रेट, किसानों की सूची
import { sb, useState, useEffect, useCallback } from './lib.js';

// किसी तारीख का लाइव क्यू (queue_state बदलते ही अपने आप ताज़ा होता है, हर 15 सेकंड में भी)
export function useQueue(date) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('get_queue', { p_date: date });
    if (!error) setRows(data || []);
    setLoading(false);
  }, [date]);
  useEffect(() => {
    setLoading(true);
    load();
    const ch = sb.channel('queue-' + date + '-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queue_state' }, () => load())
      .subscribe();
    const t = setInterval(load, 15000);
    return () => { clearInterval(t); sb.removeChannel(ch); };
  }, [date]);
  return { rows, loading, reload: load };
}

// ऑनर की सेटिंग + चालू पानी का रेट
export function useSettings() {
  const [settings, setSettings] = useState(null);
  const [rate, setRate] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const [s, r] = await Promise.all([
      sb.from('settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('water_rates').select('*').eq('is_active', true).maybeSingle(),
    ]);
    setSettings(s.data || null);
    setRate(r.data || null);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, []);
  const qrUrl = settings && settings.qr_path
    ? sb.storage.from('qr').getPublicUrl(settings.qr_path).data.publicUrl : null;
  return { settings, rate, qrUrl, loading, reload: load };
}

// सभी किसान (एडमिन के लिए)
export function useFarmers() {
  const [farmers, setFarmers] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const { data } = await sb.from('profiles').select('*').eq('role', 'farmer').order('full_name');
    setFarmers(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, []);
  return { farmers, loading, reload: load };
}
