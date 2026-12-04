import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Link as LinkIcon } from 'lucide-react';
import { publicBookingUrl, type SavedPublicBookingLink } from './public-booking-links';
import PassengerBookingPush from './PassengerBookingPush';
import './public-booking-management.css';

export default function PublicBookingAccessCard({ link, waiting = true }: { link: SavedPublicBookingLink; waiting?: boolean }) {
  const url = publicBookingUrl(link);
  const [copied, setCopied] = useState(false), [manual, setManual] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setCopied(false); setManual(false); }, [url]);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setManual(false); }
    catch { setManual(true); requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); }); }
  }
  if (!url) return null;
  return <>{waiting && <PassengerBookingPush key={link.id} link={link} />}<section className="public-private-link-card" aria-label="ჯავშნის პირადი ბმული">
    <h3><LinkIcon size={20} />შეინახეთ პირადი ბმული</h3>
    <p>ამ ბმულით შეგიძლიათ ჯავშნის ნახვა და გაუქმება. ბმულის მქონე პირსაც იგივე წვდომა ექნება.</p>
    <div className="public-private-link-actions"><a href={url}><ExternalLink size={18} />ჩემი ჯავშნის ნახვა / გაუქმება</a><button type="button" onClick={() => { void copy(); }}>{copied ? <Check size={18} /> : <Copy size={18} />}{copied ? 'დაკოპირებულია' : 'ბმულის კოპირება'}</button></div>
    {copied && <span className="public-private-link-copied" role="status">პირადი ბმული დაკოპირებულია.</span>}
    {manual && <label className="public-private-link-manual">მონიშნეთ და დააკოპირეთ ბმული<input ref={input} type="url" aria-label="პირადი ბმული" readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>}
  </section></>;
}
