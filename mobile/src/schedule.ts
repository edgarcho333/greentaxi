import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { departures, explain, offline } from './api';

type Schedule = Awaited<ReturnType<typeof departures>>;
const departureAt = (day: string, time: string) => Date.parse(day + 'T' + time + ':00+04:00');
const serverTime = (list: Schedule) => Date.parse(list.window.serverNow) + performance.now() - list.at;
const unavailable = 'არჩეული რეისი აღარ არის ხელმისაწვდომი. აირჩიეთ სხვა დრო. სხვა მონაცემები შენახულია.';

export function useSchedule() {
  const [requested, choose] = useState('');
  const [time, select] = useState('');
  const selected = useRef('');
  const [notice, announce] = useState('');
  function setTime(value: string) {
    selected.current = value;
    select(value);
    announce('');
  }
  const [list, setList] = useState<Schedule>();
  const date = requested || list?.date || '';
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(true);
  const reload = useRef<() => void>(() => {});

  // Expiry belongs to the last snapshot, independent of connection or request state.
  // Retrying a failed refresh must not cancel the expiry timer.
  useEffect(() => {
    if (!list || !list.times.length || list.date !== date) return;
    const first = departureAt(date, list.times[0]);
    const timer = setTimeout(
      () => {
        const now = serverTime(list);
        const times = list.times.filter((t) => departureAt(date, t) > now);
        if (selected.current && !times.includes(selected.current)) {
          setTime('');
          announce(unavailable);
        }
        setList((current) => (current === list ? { ...list, times } : current));
      },
      Math.max(0, first - serverTime(list)) + 20,
    );
    return () => clearTimeout(timer);
  }, [list, date]);

  useEffect(() => {
    let alive = true,
      serial = 0;
    let previousDay = requested;
    let initial = true;
    let active = AppState.currentState !== 'background';
    let timer: ReturnType<typeof setTimeout>;
    const web = Platform.OS === 'web' && typeof window !== 'undefined' ? window : null;
    let connected = web?.navigator.onLine !== false;
    async function load(force = false) {
      if (!alive || !active || !connected) return;
      const id = ++serial;
      clearTimeout(timer);
      try {
        const next = await departures(requested, force);
        if (!alive || serial !== id) return;
        // The server controls which departures the public can request.
        if (!next.times.length && next.date === next.window.today && !selected.current) {
          setList(next);
          choose(next.window.tomorrow);
          setChecking(true);
          setError('');
          return;
        }
        setError('');
        setChecking(false);
        if (previousDay && previousDay !== next.date) {
          choose('');
          setTime('');
          announce('დღე შეიცვალა. აირჩიეთ გამგზავრების დრო. სხვა მონაცემები შენახულია.');
        } else if (selected.current && !next.times.includes(selected.current)) {
          setTime('');
          announce(unavailable);
        } else if (initial && !selected.current && next.times.length) setTime(next.times[0]);
        initial = false;
        previousDay = next.date;
        setList(next);
        // The server is the clock. Refresh on minute boundaries, including Tbilisi midnight.
        timer = setTimeout(load, 60200 - (Date.parse(next.window.serverNow) % 60000));
      } catch (e) {
        if (!alive || serial !== id) return;
        setChecking(true);
        setError(explain(e));
        timer = setTimeout(load, 10000);
      }
    }
    function invalidate() {
      ++serial;
      clearTimeout(timer);
      setChecking(true);
    }
    function refresh() {
      invalidate();
      if (!connected) setError(offline);
      else void load(true);
    }
    function online() {
      connected = true;
      refresh();
    }
    function disconnect() {
      connected = false;
      invalidate();
      setError(offline);
    }
    reload.current = refresh;
    if (connected) void load();
    else timer = setTimeout(disconnect, 0);
    web?.addEventListener('online', online);
    web?.addEventListener('offline', disconnect);
    const sub = AppState.addEventListener('change', (s) => {
      active = s === 'active';
      if (active) refresh();
      else invalidate();
    });
    return () => {
      alive = false;
      sub.remove();
      web?.removeEventListener('online', online);
      web?.removeEventListener('offline', disconnect);
      clearTimeout(timer);
    };
  }, [requested]);
  return {
    date,
    time,
    setTime,
    choose: (d: string) => {
      if (date !== d) {
        setChecking(true);
        choose(d);
        setTime('');
        setError('');
      }
    },
    days: list?.window,
    terminal: list?.terminal,
    notice,
    times: date === list?.date ? list.times : [],
    loading: !error && list?.date !== date,
    checking,
    refresh: () => reload.current(),
    error,
  };
}

const months = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
export const dayLabel = (date: string, lang = 'ka') =>
  lang === 'ka'
    ? Number(date.slice(8)) + ' ' + months[Number(date.slice(5, 7)) - 1]
    : new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }).format(new Date(date + 'T12:00:00Z'));
export const deadlineLabel = (value: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const part = (key: string) => parts.find((p) => p.type === key)?.value;
  return part('day') + '/' + part('month') + '/' + part('year') + ' · ' + part('hour') + ':' + part('minute');
};
