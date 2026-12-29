import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, LoaderCircle, MessageSquareText, Pause, Play, RotateCcw, Send } from 'lucide-react';
import {
  request,
  type SmsAudience,
  type SmsBalance,
  type SmsBroadcastRecord,
  type SmsBroadcastSummary,
} from '../../api';

type Feedback = { kind: 'success' | 'error'; message: string } | null;

const DEFAULT_TEXT = 'გორი-თბილისის ონლაინ ჯავშანი უკვე მწვანე ტაქსის აპლიკაციაშია! გადმოწერეთ აქ: https://green-taxi.ge';
const SHORT_TEXT = 'მწვანე ტაქსის ჯავშანი აპშია! გადმოწერეთ აქ: https://green-taxi.ge';

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.';

function countSegments(text: string): { length: number; unicode: boolean; segments: number } {
  const length = text.length;
  const unicode = /[^\x20-\x7E\r\n]/.test(text);
  if (length === 0) return { length: 0, unicode, segments: 0 };
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return { length, unicode, segments: length <= single ? 1 : Math.ceil(length / multi) };
}

function estimateSenderGeCost(totalSms: number): { tierGel: number; steppedGel: number } {
  if (totalSms <= 0) return { tierGel: 0, steppedGel: 0 };
  const tierRate = totalSms >= 10_000 ? 0.01 : totalSms >= 5_000 ? 0.015 : totalSms >= 2_000 ? 0.02 : 0.025;
  const tierGel = totalSms * tierRate;
  let remaining = totalSms;
  let stepped = 0;
  const brackets: Array<[number, number]> = [[1999, 0.025], [3000, 0.02], [5000, 0.015], [Infinity, 0.01]];
  for (const [cap, rate] of brackets) {
    const take = Math.min(remaining, cap);
    stepped += take * rate;
    remaining -= take;
    if (remaining <= 0) break;
  }
  return { tierGel, steppedGel: stepped };
}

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

function statusLabel(status: SmsBroadcastRecord['status']): string {
  if (status === 'completed') return 'დასრულებულია';
  if (status === 'sending') return 'იგზავნება';
  if (status === 'paused') return 'შეჩერებულია';
  if (status === 'failed') return 'შეცდომა';
  return 'მზადაა';
}

function audienceLabel(audience: SmsAudience): string {
  if (audience === 'ordered') return '1+ ჯავშნით';
  if (audience === 'recent30') return 'ბოლო 30 დღე';
  return 'ყველა მგზავრი';
}

export default function SmsBroadcastPanel() {
  const [summary, setSummary] = useState<SmsBroadcastSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const [content, setContent] = useState(DEFAULT_TEXT);
  const [audience, setAudience] = useState<SmsAudience>('all');
  const [smsno, setSmsno] = useState<1 | 2>(2);

  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState<SmsBroadcastRecord | null>(null);
  const [running, setRunning] = useState(false);
  const stopRequested = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopRequested.current = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await request<SmsBroadcastSummary>('/admin/sms/summary');
      if (!mounted.current) return;
      setSummary(data);
    } catch (error) {
      if (mounted.current) setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveKey(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 12 || savingKey) return;
    setSavingKey(true);
    setFeedback(null);
    try {
      const data = await request<SmsBroadcastSummary>('/admin/sms/config', {
        method: 'PUT',
        body: JSON.stringify({ apiKey: trimmed }),
      });
      setSummary(data);
      setApiKeyInput('');
      setShowKeyForm(false);
      setFeedback({ kind: 'success', message: 'Sender.ge API გასაღები შენახულია.' });
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setSavingKey(false);
    }
  }

  async function sendTest(event: React.FormEvent) {
    event.preventDefault();
    const cleanText = content.trim();
    if (!testPhone.trim() || cleanText.length < 2 || sendingTest || running) return;
    setSendingTest(true);
    setFeedback(null);
    try {
      const result = await request<{ ok: true; phone: string; messageId: string; qnt: number; balance: SmsBalance | null }>('/admin/sms/test', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone.trim(), content: cleanText, smsno }),
      });
      if (result.balance && summary) {
        setSummary({ ...summary, balance: result.balance });
      }
      setFeedback({ kind: 'success', message: `სატესტო SMS გაიგზავნა ნომერზე ${result.phone} (${result.qnt} SMS სეგმენტი).` });
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setSendingTest(false);
    }
  }

  const runCampaignLoop = useCallback(async (initial: SmsBroadcastRecord) => {
    stopRequested.current = false;
    setRunning(true);
    setActiveCampaign(initial);
    setFeedback(null);
    let current = initial;
    try {
      while (mounted.current && !stopRequested.current && current.status !== 'completed') {
        const step = await request<{
          campaign: SmsBroadcastRecord;
          processedInBatch: number;
          sentInBatch: number;
          failedInBatch: number;
          stoppedReason: 'completed' | 'insufficient_balance' | null;
        }>(`/admin/sms/campaigns/${current.id}/step`, {
          method: 'POST',
          body: JSON.stringify({ batchSize: 40 }),
        });
        if (!mounted.current) return;
        current = step.campaign;
        setActiveCampaign(current);
        setSummary(prev => prev ? {
          ...prev,
          recent: [current, ...prev.recent.filter(item => item.id !== current.id)].slice(0, 10),
        } : prev);
        if (step.stoppedReason === 'insufficient_balance') {
          setFeedback({ kind: 'error', message: `ბალანსი ამოიწურა — კამპანია შეჩერდა (${current.sentCount}/${current.totalRecipients}). შევსების შემდეგ შეგიძლიათ გააგრძელოთ დუბლიკატების გარეშე.` });
          break;
        }
        if (step.stoppedReason === 'completed' || current.status === 'completed' || current.pendingCount === 0) {
          setFeedback({
            kind: 'success',
            message: `დაგზავნა დასრულდა: გაიგზავნა ${current.sentCount} ნომერზე (${current.smsUnits} SMS)${current.failedCount > 0 ? ` · ${current.failedCount} შეცდომა` : ''}.`,
          });
          break;
        }
      }
      if (stopRequested.current && mounted.current && current.status !== 'completed') {
        const paused = await request<{ campaign: SmsBroadcastRecord }>(`/admin/sms/campaigns/${current.id}/pause`, {
          method: 'POST',
          body: '{}',
        }).catch(() => null);
        if (paused?.campaign && mounted.current) {
          setActiveCampaign(paused.campaign);
          setFeedback({ kind: 'success', message: `დაგზავნა შეჩერდა (${paused.campaign.sentCount}/${paused.campaign.totalRecipients}). ნებისმიერ დროს შეგიძლიათ გააგრძელოთ.` });
        }
      }
    } catch (error) {
      if (mounted.current) {
        setFeedback({ kind: 'error', message: `დაგზავნა შეჩერდა: ${errorMessage(error)}. შეგიძლიათ გააგრძელოთ იქიდან, სადაც გაჩერდა.` });
      }
    } finally {
      if (mounted.current) {
        setRunning(false);
        void load();
      }
    }
  }, [load]);

  async function startConfirmedBroadcast() {
    const cleanText = content.trim();
    if (cleanText.length < 2 || running) return;
    setConfirmOpen(false);
    setFeedback(null);
    try {
      const created = await request<SmsBroadcastSummary & { campaign: SmsBroadcastRecord }>('/admin/sms/campaigns', {
        method: 'POST',
        body: JSON.stringify({ content: cleanText, smsno, audience }),
      });
      setSummary({
        configured: created.configured,
        maskedKey: created.maskedKey,
        balance: created.balance,
        counts: created.counts,
        recent: created.recent,
      });
      await runCampaignLoop(created.campaign);
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    }
  }

  const configured = summary?.configured ?? false;
  const balance = summary?.balance ?? null;
  const counts = summary?.counts;
  const recent = summary?.recent ?? [];
  const recipientCount = counts ? counts[audience] : 0;
  const metrics = countSegments(content.trim());
  const totalSms = recipientCount * metrics.segments;
  const cost = estimateSenderGeCost(totalSms);
  const spinner = <LoaderCircle className="admin-config-spinner" size={17} />;
  const excludedTotal = counts
    ? counts.excluded.testOrFake + counts.excluded.foreign + counts.excluded.landline + counts.excluded.invalid
    : 0;

  return (
    <section className="admin-config-card admin-config-sms" data-sms-broadcast-panel>
      <div className="admin-config-heading">
        <div className="admin-config-icon"><MessageSquareText size={23} /></div>
        <div>
          <h2>SMS დაგზავნა (Sender.ge)</h2>
          <p>გაუგზავნეთ SMS ბაზაში არსებულ მგზავრებს ერთდროულად — სატესტო, უცხოური და არასწორი ნომრები ავტომატურად იფილტრება.</p>
        </div>
      </div>

      {feedback && (
        <div className={`admin-config-feedback ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
          {feedback.kind === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="admin-sms-status-bar">
        <div className="admin-sms-status-chips">
          <span className={`admin-config-status ${configured ? '' : 'revoked'}`}>
            {configured ? `Sender.ge ჩართულია (${summary?.maskedKey})` : 'API გასაღები არ არის შეყვანილი'}
          </span>
          {balance && (
            <span className="admin-config-counter">
              ბალანსი: <strong>{balance.balance.toFixed(2)} ₾</strong>
            </span>
          )}
          {balance && balance.overdue > 0 && (
            <span className="admin-sms-overdue">დავალიანება: {balance.overdue.toFixed(2)} ₾</span>
          )}
        </div>
        <div className="admin-config-actions">
          <button
            type="button"
            className="admin-config-button secondary"
            onClick={() => setShowKeyForm(v => !v)}
            disabled={running}
          >
            <KeyRound size={15} />
            {configured ? 'გასაღების შეცვლა' : 'API გასაღების შეყვანა'}
          </button>
          <button
            type="button"
            className="admin-config-icon-button"
            aria-label="ბალანსისა და ნომრების განახლება"
            onClick={() => void load()}
            disabled={loading || running}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {(!configured || showKeyForm) && (
        <form onSubmit={saveKey} className="admin-sms-key-form">
          <label>
            Sender.ge API გასაღები (Any IP ჩართული უნდა იყოს)
            <input
              type="password"
              value={apiKeyInput}
              onChange={event => setApiKeyInput(event.target.value)}
              placeholder="ჩასვით Sender.ge API გასაღები"
              minLength={12}
              maxLength={128}
              required
              disabled={savingKey}
            />
          </label>
          <button type="submit" className="admin-config-button primary" disabled={savingKey || apiKeyInput.trim().length < 12}>
            {savingKey ? spinner : <KeyRound size={15} />}
            შენახვა
          </button>
        </form>
      )}

      {activeCampaign && (running || activeCampaign.status === 'paused' || activeCampaign.status === 'sending') && (
        <div className="admin-sms-progress-box" role="status" aria-live="polite">
          <div className="admin-sms-progress-head">
            <strong>
              {running ? 'იგზავნება SMS კამპანია…' : `კამპანია #${activeCampaign.id} — ${statusLabel(activeCampaign.status)}`}
            </strong>
            <span>
              {activeCampaign.sentCount} / {activeCampaign.totalRecipients} ({Math.round((activeCampaign.sentCount / Math.max(1, activeCampaign.totalRecipients)) * 100)}%)
              {activeCampaign.failedCount > 0 ? ` · ${activeCampaign.failedCount} შეცდომა` : ''}
            </span>
          </div>
          <div className="admin-sms-progress-track">
            <div
              className="admin-sms-progress-fill"
              style={{ width: `${Math.min(100, Math.round(((activeCampaign.sentCount + activeCampaign.failedCount) / Math.max(1, activeCampaign.totalRecipients)) * 100))}%` }}
            />
          </div>
          <div className="admin-sms-progress-actions">
            {running ? (
              <button type="button" className="admin-config-button secondary" onClick={() => { stopRequested.current = true; }}>
                <Pause size={15} /> პაუზა
              </button>
            ) : activeCampaign.pendingCount > 0 ? (
              <button type="button" className="admin-config-button primary" onClick={() => void runCampaignLoop(activeCampaign)}>
                <Play size={15} /> გაგრძელება ({activeCampaign.pendingCount} დარჩა)
              </button>
            ) : null}
          </div>
        </div>
      )}

      <div className="admin-config-device-columns">
        <div className="admin-config-device-setup">
          <div className="admin-config-section-label">
            <span className="admin-config-eyebrow">ახალი SMS დაგზავნა</span>
            <span className="admin-config-counter">{loading ? '…' : `${recipientCount} ნომერი`}</span>
          </div>

          <div className="admin-config-device-form">
            <div className="admin-config-input-row">
              <label>
                მიმღებები
                <select value={audience} onChange={event => { setAudience(event.target.value as SmsAudience); setConfirmOpen(false); }} disabled={running}>
                  <option value="all">ყველა რეალური მგზავრი ({counts?.all ?? '…'})</option>
                  <option value="ordered">მინიმუმ 1 ჯავშნით ({counts?.ordered ?? '…'})</option>
                  <option value="recent30">ბოლო 30 დღეში აქტიური ({counts?.recent30 ?? '…'})</option>
                </select>
              </label>
              <label>
                SMS ტიპი
                <select value={smsno} onChange={event => setSmsno(Number(event.target.value) === 1 ? 1 : 2)} disabled={running}>
                  <option value={2}>საინფორმაციო (NO-SMS-ის გარეშე)</option>
                  <option value={1}>სარეკლამო (NO-SMS დანართით)</option>
                </select>
              </label>
            </div>

            {counts && excludedTotal > 0 && (
              <p className="admin-sms-excluded-note">
                ავტომატურად გამოირიცხა {excludedTotal} ნომერი ({counts.excluded.testOrFake} სატესტო/ყალბი, {counts.excluded.foreign} უცხოური, {counts.excluded.landline} ქალაქის, {counts.excluded.invalid} არასწორი).
              </p>
            )}

            <label>
              SMS ტექსტი
              <textarea
                rows={3}
                value={content}
                onChange={event => { setContent(event.target.value); setConfirmOpen(false); }}
                minLength={2}
                maxLength={500}
                disabled={running}
              />
            </label>

            <div className="admin-sms-presets">
              <button type="button" className="admin-sms-preset-btn" onClick={() => setContent(DEFAULT_TEXT)} disabled={running}>
                სრული ტექსტი (2 SMS)
              </button>
              <button type="button" className="admin-sms-preset-btn" onClick={() => setContent(SHORT_TEXT)} disabled={running}>
                მოკლე ტექსტი (1 SMS)
              </button>
            </div>

            <div className="admin-sms-estimate">
              <span><strong>{metrics.length}</strong> სიმბოლო · <strong>{metrics.segments} SMS</strong> / მგზავრზე</span>
              <span>ჯამში: <strong>{totalSms.toLocaleString('en-US')} SMS</strong></span>
              <span>სავარაუდო ფასი: <strong>{cost.tierGel.toFixed(0)} – {cost.steppedGel.toFixed(0)} ₾</strong></span>
            </div>

            <form onSubmit={sendTest} className="admin-sms-test-row">
              <input
                type="tel"
                value={testPhone}
                onChange={event => setTestPhone(event.target.value)}
                placeholder="სატესტო ნომერი (მაგ. 579 53 53 20)"
                aria-label="სატესტო ტელეფონის ნომერი"
                disabled={sendingTest || running || !configured}
              />
              <button
                type="submit"
                className="admin-config-button secondary"
                disabled={sendingTest || running || !configured || !testPhone.trim() || content.trim().length < 2}
              >
                {sendingTest ? spinner : <Send size={15} />}
                სატესტო (1 ნომერზე)
              </button>
            </form>

            {!confirmOpen ? (
              <button
                type="button"
                className="admin-config-button primary"
                onClick={() => setConfirmOpen(true)}
                disabled={running || loading || !configured || recipientCount === 0 || content.trim().length < 2}
              >
                {running ? spinner : <Send size={16} />}
                ყველასთან გაგზავნა ({recipientCount} ნომერი)
              </button>
            ) : (
              <div className="admin-sms-confirm-box" role="alert">
                <p>
                  ნამდვილად გავგზავნოთ SMS <strong>{recipientCount}</strong> მგზავრთან (<strong>{totalSms.toLocaleString('en-US')} SMS</strong> · ~{cost.tierGel.toFixed(0)}–{cost.steppedGel.toFixed(0)} ₾)?
                </p>
                <div className="admin-config-actions">
                  <button type="button" className="admin-config-button primary" onClick={() => void startConfirmedBroadcast()} disabled={running}>
                    <Send size={15} /> დიახ, დავიწყო გაგზავნა
                  </button>
                  <button type="button" className="admin-config-button secondary" onClick={() => setConfirmOpen(false)} disabled={running}>
                    გაუქმება
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="admin-config-section-label">
            <span className="admin-config-eyebrow">ბოლო SMS დაგზავნები</span>
            <span className="admin-config-counter">{recent.length}</span>
          </div>
          {loading ? (
            <div className="admin-config-loading">{spinner}იტვირთება…</div>
          ) : recent.length === 0 ? (
            <div className="admin-config-empty">მასობრივი SMS ჯერ არ გაგზავნილა.</div>
          ) : (
            <div className="admin-config-device-list">
              {recent.map(item => (
                <div className="admin-config-device" key={item.id}>
                  <div className="admin-config-device-top">
                    <strong>#{item.id} · {audienceLabel(item.audience)}</strong>
                    <span className="admin-config-status">{statusLabel(item.status)} · {item.sentCount}/{item.totalRecipients}</span>
                  </div>
                  <p className="admin-config-broadcast-body">{item.content}</p>
                  <p className="admin-config-broadcast-meta">
                    {formatStamp(item.createdAt)}{item.createdByName ? ` · ${item.createdByName}` : ''}
                    {item.smsUnits > 0 ? ` · ${item.smsUnits} SMS` : ''}
                    {item.failedCount > 0 ? ` · ${item.failedCount} შეცდომა` : ''}
                  </p>
                  {item.pendingCount > 0 && item.status !== 'completed' && !running && (
                    <button
                      type="button"
                      className="admin-config-button secondary"
                      style={{ marginTop: 10 }}
                      onClick={() => void runCampaignLoop(item)}
                    >
                      <Play size={14} /> გაგრძელება ({item.pendingCount} დარჩა)
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
