import { useEffect, useState } from 'react';
import { request, type PublicConfig } from '../../api';
import WebsiteBookings from './WebsiteBookings';

type Props = {
  bookingId: number;
  onLogout: () => Promise<void>;
  onSessionExpired: () => void;
};

export default function OperatorBookingReview({ bookingId, onLogout, onSessionExpired }: Props) {
  const [config, setConfig] = useState<PublicConfig>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request<PublicConfig>('/public/config', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setConfig(value); })
      .catch(() => { if (!controller.signal.aborted) setError('მონაცემები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი.'); });
    return () => controller.abort();
  }, [revision]);

  if (!config) return <main className="app-loading">
    {error ? <><p role="alert">{error}</p><button onClick={() => setRevision(value => value + 1)}>ხელახლა ცდა</button></> : <p role="status">იტვირთება…</p>}
  </main>;
  return <WebsiteBookings config={config} focusedId={bookingId} onLogout={onLogout} onSessionExpired={onSessionExpired} />;
}
