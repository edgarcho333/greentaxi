export const PUBLIC_BOOKING_DIRECTION = 'gori-tbilisi' as const;
export const PUBLIC_TOMORROW_MAX_TIME = '13:00' as const;
export const PUBLIC_BOOKING_OFFICE_PHONE = '597038080' as const;

export type PublicBookingWindow = {
  today: string;
  tomorrow: string;
  serverNow: string;
  tomorrowMaxTime: typeof PUBLIC_TOMORROW_MAX_TIME;
};

const tbilisiCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function publicBookingWindow(now: Date): PublicBookingWindow {
  const parts = tbilisiCalendar.formatToParts(now);
  const today = ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
  const nextDay = new Date(`${today}T12:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  return { today, tomorrow: nextDay.toISOString().slice(0, 10), serverNow: now.toISOString(), tomorrowMaxTime: PUBLIC_TOMORROW_MAX_TIME };
}
