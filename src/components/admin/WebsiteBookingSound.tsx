import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

type Counts = { website?: number; lastWebsiteId?: number | null; lastCreatedWebsiteId?: number | null };
const preferenceKey = 'greentaxi_website_booking_sound';
const playedKey = 'greentaxi_website_booking_sound_last_id';
const positiveId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
function preference() { try { return localStorage.getItem(preferenceKey) === 'on'; } catch { return false; } }
function savePreference(enabled: boolean) { try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch { /* Sound still works without storage. */ } }

function play(context: AudioContext, finished: () => void) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  oscillator.type = 'triangle';
  oscillator.connect(gain); gain.connect(context.destination);
  // Five sustained two-note pulses are easier to hear in a busy office.
  // Keep headroom below full scale and short fades to avoid clicks.
  for (let pulse = 0; pulse < 5; pulse++) {
    const at = start + pulse;
    oscillator.frequency.setValueAtTime(740, at);
    oscillator.frequency.setValueAtTime(988, at + .28);
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(.9, at + .025);
    gain.gain.setValueAtTime(.9, at + .64);
    gain.gain.exponentialRampToValueAtTime(.001, at + .8);
  }
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); finished(); };
  oscillator.start(start); oscillator.stop(start + 4.82);
}

export function useWebsiteBookingSound() {
  const [enabled, setEnabled] = useState(preference);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabledRef = useRef(enabled);
  const audio = useRef<AudioContext | null>(null);
  const ringing = useRef<AudioContext | null>(null);
  const baseline = useRef<number | undefined>(undefined);
  const mounted = useRef(false);
  const activating = useRef(false);

  const closeAudio = useCallback(() => {
    const context = audio.current; audio.current = null;
    ringing.current = null;
    if (mounted.current) setReady(false);
    if (context) { context.onstatechange = null; void context.close().catch(() => {}); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const changed = (event: StorageEvent) => {
      if (event.key !== preferenceKey) return;
      const value = event.newValue === 'on'; enabledRef.current = value; setEnabled(value);
      if (!value) closeAudio();
    };
    window.addEventListener('storage', changed);
    return () => { mounted.current = false; window.removeEventListener('storage', changed); closeAudio(); };
  }, [closeAudio]);

  const toggle = useCallback(async () => {
    if (activating.current) return;
    if (enabledRef.current && audio.current?.state === 'running') {
      enabledRef.current = false; setEnabled(false); savePreference(false); setError(''); closeAudio(); return;
    }
    activating.current = true; setBusy(true); setError('');
    try {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) throw new Error('audio_unavailable');
      // This constructor/resume runs only from the sound button's user gesture.
      const context = audio.current ?? new Audio(); audio.current = context;
      context.onstatechange = () => { if (mounted.current && audio.current === context) setReady(context.state === 'running'); };
      if (context.state !== 'running') await context.resume();
      if (!mounted.current || audio.current !== context) return;
      if (context.state !== 'running') throw new Error('audio_not_running');
      enabledRef.current = true; setEnabled(true); setReady(true); savePreference(true);
    } catch {
      closeAudio();
      if (mounted.current) setError('ხმა ვერ ჩაირთო. სცადეთ ხელახლა.');
    } finally { activating.current = false; if (mounted.current) setBusy(false); }
  }, [closeAudio]);

  const observe = useCallback((counts: Counts) => {
    const pending = positiveId(counts.lastWebsiteId);
    const ceiling = Math.max(pending, positiveId(counts.lastCreatedWebsiteId));
    const previous = baseline.current;
    // The all-public high-water ID includes handled/deleted requests. Restoring
    // one therefore cannot look like a newly created booking after an empty queue.
    baseline.current = Math.max(previous ?? 0, ceiling);
    if (previous === undefined || !(counts.website && counts.website > 0) || pending <= previous) return;
    const context = audio.current;
    if (!enabledRef.current || context?.state !== 'running') return;
    try {
      // Best-effort deduplication for another tab of the same browser.
      try { if (Number(localStorage.getItem(playedKey)) >= pending) return; } catch { /* Private mode may deny storage. */ }
      // Coalesce requests received during an alert so loud signals never stack.
      if (ringing.current !== context) {
        ringing.current = context;
        try { play(context, () => { if (ringing.current === context) ringing.current = null; }); }
        catch (cause) { ringing.current = null; throw cause; }
      }
      try { localStorage.setItem(playedKey, String(pending)); } catch { /* This tab's baseline still prevents repeats. */ }
    } catch { /* The visible counter remains available when the device cannot play audio. */ }
  }, []);

  return { enabled, ready, busy, error, toggle, observe };
}

export default function WebsiteBookingSound({ sound }: { sound: ReturnType<typeof useWebsiteBookingSound> }) {
  const active = sound.enabled && sound.ready;
  const label = sound.busy ? 'ხმა ირთვება…' : active ? 'ხმა ჩართულია' : sound.enabled ? 'ხმის გააქტიურება' : 'ხმის ჩართვა';
  return <div className="admin-website-sound">
    <button type="button" className={`admin-website-sound-toggle${active ? ' is-on' : ''}`} data-website-booking-sound aria-pressed={active} disabled={sound.busy} aria-label={`საიტის ახალი ჯავშნების ხმა — ${active ? 'გამორთვა' : 'ჩართვა'}`} onClick={() => void sound.toggle()}>{active ? <Volume2 size={22} /> : <VolumeX size={22} />}<span>{label}</span></button>
    {sound.error && <span className="admin-website-sound-error" role="status">{sound.error}</span>}
  </div>;
}
