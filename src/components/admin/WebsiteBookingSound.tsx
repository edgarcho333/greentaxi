import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

type Counts = { website?: number; lastWebsiteId?: number | null; lastCreatedWebsiteId?: number | null; lastPassengerCancelId?: number | null };
const preferenceKey = 'greentaxi_website_booking_sound';
const playedKey = 'greentaxi_website_booking_sound_last_id';
const cancelPlayedKey = 'greentaxi_passenger_cancel_sound_last_id';
const positiveId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
function preference() { try { return localStorage.getItem(preferenceKey) === 'on'; } catch { return false; } }
function savePreference(enabled: boolean) { try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch { /* Sound still works without storage. */ } }

function play(context: AudioContext, finished: () => void) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  oscillator.type = 'sine';
  oscillator.connect(gain); gain.connect(context.destination);
  // A soft G–C chime: a short pickup followed by a gently decaying bell.
  oscillator.frequency.setValueAtTime(784, start);
  oscillator.frequency.setValueAtTime(1046.5, start + .13);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(.14, start + .012);
  gain.gain.exponentialRampToValueAtTime(.008, start + .13);
  gain.gain.exponentialRampToValueAtTime(.12, start + .145);
  gain.gain.exponentialRampToValueAtTime(.0001, start + .62);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); finished(); };
  oscillator.start(start); oscillator.stop(start + .63);
}

function playCancel(context: AudioContext, finished: () => void) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  oscillator.type = 'triangle';
  oscillator.connect(gain); gain.connect(context.destination);
  // Distinct descending A5 -> D5 alert so operators distinguish a cancellation from a new booking.
  oscillator.frequency.setValueAtTime(880, start);
  oscillator.frequency.setValueAtTime(587.33, start + .16);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(.16, start + .015);
  gain.gain.exponentialRampToValueAtTime(.01, start + .16);
  gain.gain.exponentialRampToValueAtTime(.15, start + .175);
  gain.gain.exponentialRampToValueAtTime(.0001, start + .68);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); finished(); };
  oscillator.start(start); oscillator.stop(start + .7);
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
  const cancelBaseline = useRef<number | undefined>(undefined);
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
    const cancelId = positiveId(counts.lastPassengerCancelId);
    const previousCancel = cancelBaseline.current;
    cancelBaseline.current = Math.max(previousCancel ?? 0, cancelId);
    if (previousCancel !== undefined && cancelId > previousCancel) {
      const context = audio.current;
      if (enabledRef.current && context?.state === 'running') {
        let alreadyPlayed = false;
        try { alreadyPlayed = Number(localStorage.getItem(cancelPlayedKey)) >= cancelId; } catch { /* Optional storage. */ }
        if (!alreadyPlayed && ringing.current !== context) {
          ringing.current = context;
          try {
            playCancel(context, () => { if (ringing.current === context) ringing.current = null; });
            try { localStorage.setItem(cancelPlayedKey, String(cancelId)); } catch { /* Optional storage. */ }
          } catch { ringing.current = null; }
        }
      }
    }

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
      // Coalesce requests received during the same chime.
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
