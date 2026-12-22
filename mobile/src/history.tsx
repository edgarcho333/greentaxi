import { useLanguage } from './language';
import { ActivityIndicator, View } from 'react-native';
import { useEffect, useState } from 'react';
import Animated, {
  Easing,
  FadeInDown,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { router, useIsFocused } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import {
  BackArrowIcon,
  BellIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  ClockIcon,
  TicketIcon,
  XCircleIcon,
} from './Icons';
import { type Booking, stops } from './api';
import { Button, Page, T, Tap, s, green, gray, ink, pine } from './ui';
import { hasDeparted, useOrders } from './orders';
import { dayLabel } from './schedule';
import { PushControls } from './PushControls';

type Copy = ReturnType<typeof useLanguage>;
type BadgeTheme = { text: string; fg: string; bg: string; dot: string };
const status = (b: Booking, { t }: Copy): BadgeTheme =>
  b.staffDecision === 'rejected'
    ? {
        text: t('უარყოფილია', 'Declined', 'Отклонено'),
        fg: '#ffffff',
        bg: '#b42318',
        dot: '#ffffff',
      }
    : b.status === 'waiting'
      ? {
          text: t('მოლოდინში', 'Pending', 'Ожидает ответа'),
          fg: '#ffffff',
          bg: '#c87400',
          dot: '#ffffff',
        }
      : b.status === 'confirmed'
        ? {
            text: t('დადასტურებულია', 'Confirmed', 'Подтверждено'),
            fg: '#ffffff',
            bg: green,
            dot: '#ffffff',
          }
        : {
            text: t('გაუქმებულია', 'Cancelled', 'Отменено'),
            fg: '#ffffff',
            bg: '#4b5750',
            dot: '#ffffff',
          };
export const route = (b: Booking, { label }: Copy) =>
  b.direction === 'gori-tbilisi'
    ? label('gori') + ' → ' + label('tbilisi')
    : label('tbilisi') + ' → ' + label('gori');
export const summary = (b: Booking, { label, t }: Copy) =>
  [
    b.bookingType === 'whole_car'
      ? label('car')
      : b.bookingType === 'parcel'
        ? label('parcel')
        : b.seats +
          t(
            ' ადგილი',
            b.seats === 1 ? ' seat' : ' seats',
            b.seats === 1 ? ' место' : b.seats < 5 ? ' места' : ' мест',
          ),
    b.luggage && label('bag'),
    b.dog && label('pet'),
  ]
    .filter(Boolean)
    .join(' · ');

/** Soft pulsing "live" dot for bookings that are still waiting or confirmed */
function LiveDot({ color }: { color: string }) {
  const reduce = useReducedMotion();
  const wave = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    wave.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.ease) }), -1, false));
    return () => cancelAnimation(wave);
  }, [wave, reduce]);
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(wave.get(), [0, 1], [0.55, 0]),
    transform: [{ scale: interpolate(wave.get(), [0, 1], [1, 2.6]) }],
  }));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: 8, height: 8, marginLeft: 2 }}
    >
      {!reduce && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: color,
            },
            ring,
          ]}
        />
      )}
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
    </View>
  );
}

export function Badge({ b, ended = false }: { b: Booking; ended?: boolean }) {
  const theme = status(b, useLanguage());
  // A trip that has already left is no longer live, even if it was never confirmed.
  const live =
    !ended && b.staffDecision !== 'rejected' && (b.status === 'waiting' || b.status === 'confirmed');
  const Icon = b.status === 'waiting' ? ClockIcon : b.status === 'confirmed' ? CheckCircleIcon : XCircleIcon;
  return (
    <View
      style={[
        s.row,
        {
          alignSelf: 'flex-start',
          backgroundColor: theme.bg,
          borderRadius: 99,
          paddingHorizontal: 13,
          paddingVertical: 7,
          gap: 7,
        },
      ]}
    >
      <Icon size={15} color={theme.fg} />
      <T weight="semi" style={{ color: theme.fg, fontSize: 13.5 }}>
        {theme.text}
      </T>
      {live && <LiveDot color={theme.dot} />}
    </View>
  );
}
export function History({ alerts = false }: { alerts?: boolean }) {
  const language = useLanguage();
  const reduce = useReducedMotion();
  const { t, lang, label } = language;
  const { orders, busy, refresh, open, error, more, loadMore } = useOrders();
  const decisions = orders.filter(
    (o) => o.data?.booking.status === 'confirmed' || o.data?.booking.staffDecision === 'rejected',
  );
  const [now, tick] = useState(() => performance.now());
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || alerts || !orders.length) return;
    const update = () => tick(performance.now());
    const initial = setTimeout(update, 0);
    const timer = setInterval(update, 15000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [focused, alerts, orders.length]);
  const isActive = (o: (typeof orders)[number]) =>
    !!o.data &&
    o.data.booking.status !== 'cancelled' &&
    !hasDeparted(o.data, Math.max(0, now - (o.at ?? now)));
  const active = orders.filter(isActive);
  const archived = orders.filter((o) => o.data && !isActive(o));
  const issues = orders.filter((o) => !o.data && o.error);
  const incomplete = alerts && issues.length > 0;
  const empty = alerts ? !decisions.length : !orders.length;
  const groups = alerts
    ? [{ label: '', items: decisions }]
    : [
        {
          label: t('მიმდინარე ჯავშნები', 'Upcoming', 'Предстоящие'),
          items: active,
        },
        { label: t('ისტორია', 'History', 'История'), items: archived },
        {
          label: t('ვერ განახლდა', 'Unable to refresh', 'Не удалось обновить'),
          items: issues,
        },
      ];
  return (
    <Page title={label(alerts ? 'alerts' : 'trips')} refreshing={busy} onRefresh={() => void refresh()}>
      {alerts ? (
        <>
          <Tap
            style={[s.row, { minHeight: 38, marginTop: -8, marginBottom: -4, gap: 7 }]}
            onPress={() => router.replace('/bookings')}
          >
            <BackArrowIcon size={17} color={ink} />
            <T weight="semi" style={{ fontSize: 14, color: ink }}>
              {label('trips')}
            </T>
          </Tap>
          <PushControls />
        </>
      ) : (
        <>
          <Tap
            onPress={() => router.navigate('/alerts')}
            accessibilityLabel={label('alerts')}
            style={[s.card, s.row]}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: green,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BellIcon color="#ffffff" size={17} />
            </View>
            <T weight="semi" style={{ flex: 1, fontSize: 15, color: ink }}>
              {label('alerts')}
            </T>
            <ChevronRightIcon color={gray} size={18} />
          </Tap>
        </>
      )}
      <View style={s.split}>
        <T style={s.text}>{t('ამ მოწყობილობაზე', 'On this device', 'На устройстве')}</T>
        <Tap
          accessibilityLabel={label('refresh')}
          style={[s.row, { minHeight: 44 }]}
          onPress={() => void refresh()}
          disabled={busy}
        >
          {busy ? <ActivityIndicator color={green} /> : <RefreshCw size={18} color={green} />}
          <T style={s.link}>{label('refresh')}</T>
        </Tap>
      </View>
      {!!error && <T style={s.error}>{error}</T>}
      {incomplete && (
        <T style={s.error}>
          {t(
            'ყველა პასუხის შემოწმება ვერ მოხერხდა. განაახლეთ სია.',
            'Refresh to check all decisions.',
            'Обновите список ответов.',
          )}
        </T>
      )}
      {!busy && !error && !incomplete && empty && (
        <View style={[s.card, { alignItems: 'center', paddingVertical: 30, paddingHorizontal: 20, gap: 14 }]}>
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: '#e7f4e9',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                backgroundColor: green,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {alerts ? <BellIcon size={23} color="#ffffff" /> : <TicketIcon size={23} color="#ffffff" />}
            </View>
          </View>
          <View style={{ alignItems: 'center', gap: 6 }}>
            <T weight="title" style={{ fontSize: 16.5, textAlign: 'center' }}>
              {!alerts
                ? t('ჯერ არ გაქვთ ჯავშანი', 'No trips yet', 'У вас пока нет поездок')
                : more
                  ? t('ბოლო ჯავშნებზე პასუხი ჯერ არ არის', 'No new decisions yet', 'Новых ответов пока нет')
                  : t('ჯერ პასუხი არ მიგიღიათ', 'No notifications yet', 'Уведомлений пока нет')}
            </T>
            {!alerts && (
              <T style={[s.text, { fontSize: 13.8, textAlign: 'center' }]}>
                {t(
                  'აირჩიეთ სასურველი დრო და გაგზავნეთ განაცხადი გორი → თბილისი',
                  'Pick a departure time and request your Gori → Tbilisi ride',
                  'Выберите время отправления и оформите поездку Гори → Тбилиси',
                )}
              </T>
            )}
          </View>
          {!alerts && (
            <View style={{ width: '100%', marginTop: 4 }}>
              <Button title={label('book')} press={() => router.navigate('/')} />
            </View>
          )}
        </View>
      )}
      {groups.map(
        ({ label, items }) =>
          items.length > 0 && (
            <View key={label} style={{ gap: 12 }}>
              {!!label && (
                <T accessibilityRole="header" style={s.title}>
                  {label}
                </T>
              )}
              {items.map(({ id, data, error: issue }, index) => {
                const b = data?.booking;
                return (
                  <Animated.View
                    key={id}
                    entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 10) * 45).springify()}
                  >
                    <Tap
                      onPress={() => open(id)}
                      style={[
                        s.card,
                        {
                          borderWidth: 1,
                          borderColor: '#dce9e2',
                          backgroundColor: 'white',
                        },
                      ]}
                    >
                      <View style={s.split}>
                        <T weight="title" style={{ fontSize: 17 }}>
                          {b ? route(b, language) : language.label('booking')}
                        </T>
                        <View style={s.row}>
                          <T style={{ fontSize: 13, color: gray }}>№{id}</T>
                          <ChevronRightIcon size={18} color={gray} />
                        </View>
                      </View>
                      {b && (
                        <>
                          <T weight="bold" style={{ fontSize: 15.5, color: pine, fontVariant: ['tabular-nums'] }}>
                            {dayLabel(b.date, lang)} {b.date.slice(0, 4)} · {b.time}
                          </T>
                          <Badge b={b} ended={!!data && !isActive({ id, data })} />
                          {!alerts && (
                            <T style={s.text}>
                              {summary(b, language)} · {stops(b)[0]}
                            </T>
                          )}
                        </>
                      )}
                      {!!issue && <T style={s.error}>{issue}</T>}
                    </Tap>
                  </Animated.View>
                );
              })}
            </View>
          ),
      )}
      {more && (
        <Tap style={s.card} disabled={busy} onPress={loadMore}>
          <T style={s.link}>{t('მეტის ნახვა', 'Show more', 'Показать ещё')}</T>
        </Tap>
      )}
    </Page>
  );
}
