import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, LoaderCircle, RotateCcw, Send } from 'lucide-react';
import { request, type PushBroadcastRecord, type PushBroadcastSummary } from '../../api';

type Feedback = { kind: 'success' | 'error'; message: string } | null;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.';

function formatStamp(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tbilisi',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('day')}/${part('month')} · ${part('hour')}:${part('minute')}`;
}

export default function PushBroadcastPanel() {
  const [summary, setSummary] = useState<PushBroadcastSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [title, setTitle] = useState('Green Taxi');
  const [body, setBody] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await request<PushBroadcastSummary>('/admin/push/broadcast');
      setSummary(data);
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < 2 || cleanBody.length < 2 || sending) return;
    setSending(true);
    setFeedback(null);
    try {
      const result = await request<PushBroadcastSummary & { broadcast: PushBroadcastRecord & { totalDevices: number } }>('/admin/push/broadcast', {
        method: 'POST',
        body: JSON.stringify({ title: cleanTitle, body: cleanBody }),
      });
      setSummary({ deviceCount: result.deviceCount, recent: result.recent });
      setBody('');
      const b = result.broadcast;
      if (b.totalDevices === 0) {
        setFeedback({ kind: 'error', message: 'რეგისტრირებული მოწყობილობა ჯერ არ არის.' });
      } else {
        const cleaned = b.removedCount > 0 ? ` · ${b.removedCount} არააქტიური წაიშალა` : '';
        const failed = b.failedCount > 0 ? ` · ${b.failedCount} ვერ მივიდა` : '';
        setFeedback({ kind: 'success', message: `შეტყობინება გაიგზავნა ${b.sentCount} მოწყობილობაზე${failed}${cleaned}.` });
      }
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setSending(false);
    }
  }

  const deviceCount = summary?.deviceCount ?? 0;
  const recent = summary?.recent ?? [];
  const spinner = <LoaderCircle className="admin-config-spinner" size={17} />;

  return (
    <section className="admin-config-card admin-config-broadcast">
      <div className="admin-config-heading">
        <div className="admin-config-icon"><Bell size={23} /></div>
        <div>
          <h2>მობილური შეტყობინებები (Push)</h2>
          <p>გაუგზავნეთ საერთო შეტყობინება ყველა მგზავრს, ვისაც Green Taxi აპში შეტყობინებები აქვს ჩართული.</p>
        </div>
      </div>

      {feedback && (
        <div className={`admin-config-feedback ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
          {feedback.kind === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="admin-config-device-columns">
        <div className="admin-config-device-setup">
          <div className="admin-config-section-label">
            <span className="admin-config-eyebrow">ახალი შეტყობინება</span>
            <div className="admin-config-actions">
              <span className="admin-config-counter">{loading ? '…' : `${deviceCount} მოწყობილობა`}</span>
              <button type="button" className="admin-config-icon-button" aria-label="მოწყობილობების რაოდენობის განახლება" onClick={() => void load()} disabled={loading || sending}>
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
          <form onSubmit={submit} className="admin-config-device-form">
            <label>
              სათაური
              <input
                value={title}
                onChange={event => setTitle(event.target.value)}
                placeholder="მაგ. Green Taxi · სიახლე"
                minLength={2}
                maxLength={100}
                required
                disabled={sending}
              />
            </label>
            <label>
              ტექსტი
              <textarea
                rows={3}
                value={body}
                onChange={event => setBody(event.target.value)}
                placeholder="მაგ. ხვალ რეისები ჩვეულებრივ 06:00-დან იწყება…"
                minLength={2}
                maxLength={500}
                required
                disabled={sending}
              />
            </label>
            <button
              type="submit"
              className="admin-config-button primary"
              disabled={sending || loading || deviceCount === 0 || title.trim().length < 2 || body.trim().length < 2}
            >
              {sending ? spinner : <Send size={16} />}
              {sending ? 'იგზავნება…' : `გაგზავნა (${deviceCount} მოწყობილობა)`}
            </button>
          </form>
        </div>

        <div>
          <div className="admin-config-section-label">
            <span className="admin-config-eyebrow">ბოლო გაგზავნილი</span>
            <span className="admin-config-counter">{recent.length}</span>
          </div>
          {loading ? (
            <div className="admin-config-loading">{spinner}იტვირთება…</div>
          ) : recent.length === 0 ? (
            <div className="admin-config-empty">საერთო შეტყობინება ჯერ არ გაგზავნილა.</div>
          ) : (
            <div className="admin-config-device-list">
              {recent.map(item => (
                <div className="admin-config-device" key={item.id}>
                  <div className="admin-config-device-top">
                    <strong>{item.title}</strong>
                    <span className="admin-config-status">{item.sentCount} გაიგზავნა</span>
                  </div>
                  <p className="admin-config-broadcast-body">{item.body}</p>
                  <p className="admin-config-broadcast-meta">
                    {formatStamp(item.createdAt)}{item.createdByName ? ` · ${item.createdByName}` : ''}
                    {item.failedCount > 0 ? ` · ${item.failedCount} შეცდომა` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
