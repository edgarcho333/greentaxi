import { artwork } from '../artwork';
import { useLanguage } from '../language';
import { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, View, Image, type ImageSourcePropType } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { router, useLocalSearchParams, useIsFocused } from 'expo-router';
import { Page, PhoneButton, T, Tap, s, green, gray, ink, line } from '../ui';
import { ApiError, readOrder, explain, stops } from '../api';
import { formatPhone } from '../../../shared/phone';
import { RefreshCw } from 'lucide-react-native';
import {
  BackArrowIcon,
  CarIcon,
  ClockIcon,
  OriginIcon,
  ParcelIcon,
  PassengersIcon,
  PhoneIcon,
  PinIcon,
} from '../Icons';
import { CopyLink } from '../PrivateLinks';
import { receipt } from '../vault';
import { hasDeparted, useOrders } from '../orders';
import { route, Badge, summary } from '../history';
import { dayLabel, deadlineLabel } from '../schedule';
import { useToast } from '../Toast';
import { hapticSuccess, hapticWarning } from '../haptics';

/** Gentle floating suspension for the ticket car while the trip is still upcoming */
function FloatingCar({ source, flip, floating }: { source: ImageSourcePropType; flip: boolean; floating: boolean }) {
  const reduce = useReducedMotion();
  const lift = useSharedValue(0);
  const run = floating && !reduce;
  useEffect(() => {
    if (!run) {
      lift.set(0);
      return;
    }
    lift.set(withRepeat(withTiming(-2.5, { duration: 1100, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(lift);
  }, [run, lift]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ scaleX: flip ? 1 : -1 }, { translateY: lift.get() }],
  }));
  return (
    <Animated.Image
      source={source}
      style={[{ position: 'absolute', bottom: '1%', left: '29%', width: '42%', height: '60%' }, motion]}
      resizeMode="contain"
    />
  );
}

// The free-cancellation countdown bar fills over the final six hours before the cutoff.
const WINDOW = 6 * 3600_000;

function DeadlineBar({ deadline, now }: { deadline: string; now: number }) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const left = Math.max(0, Date.parse(deadline) - now);
  const fraction = Math.min(1, left / WINDOW);
  const fill = useSharedValue(fraction);
  useEffect(() => {
    fill.set(reduce ? fraction : withTiming(fraction, { duration: 900, easing: Easing.linear }));
  }, [fraction, fill, reduce]);
  const bar = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));
  const hours = Math.floor(left / 3600_000);
  const minutes = Math.floor((left % 3600_000) / 60_000);
  const urgent = left <= 3600_000;
  const text = hours
    ? t(`${hours} სთ ${minutes} წთ`, `${hours}h ${minutes}m left`, `${hours} ч ${minutes} мин`)
    : t(`${minutes} წთ`, `${minutes}m left`, `${minutes} мин`);
  return (
    <View style={{ gap: 6 }}>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100), text }}
        style={{ height: 6, borderRadius: 3, backgroundColor: '#e1eae0', overflow: 'hidden' }}
      >
        <Animated.View
          style={[{ height: 6, borderRadius: 3, backgroundColor: urgent ? '#d98a00' : green }, bar]}
        />
      </View>
      <T style={{ fontSize: 12.5, color: urgent ? '#885000' : gray, fontVariant: ['tabular-nums'] }}>{text}</T>
    </View>
  );
}

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Ticket key={id} id={Number(id)} />;
}
function Ticket({ id }: { id: number }) {
  const language = useLanguage();
  const { label, t, lang } = language;
  const showToast = useToast();
  const { orders, refresh, busy, apply, track } = useOrders();
  const active = useIsFocused();
  const [confirmTarget, ask] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [problem, tell] = useState<{ at?: number; text: string }>();
  const lock = useRef(false);
  const item = orders.find((o) => o.id === id);
  const data = item?.data;
  const b = data?.booking;
  const [now, tick] = useState(() => performance.now());
  const hasData = !!data;
  useEffect(() => {
    if (!active) return;
    track(id);
    void refresh(id, hasData);
    const timer = setInterval(() => tick(performance.now()), 1000);
    return () => {
      track();
      clearInterval(timer);
    };
  }, [id, active, hasData, refresh, track]);
  const target = JSON.stringify(b);
  const check = !!b && confirmTarget === target;
  const deadline = data?.cancellation.deadline;
  const elapsed = Math.max(0, now - (item?.at ?? now));
  const serverNow = data ? Date.parse(data.serverNow) + elapsed : 0;
  const departed = data && hasDeparted(data, elapsed);
  const stale = !!item?.error;
  const allowed = !stale && data?.cancellation.allowed && (!deadline || serverNow <= Date.parse(deadline));
  const message = problem && (stale || problem.at === item?.at) ? problem.text : '';
  async function cancel() {
    if (lock.current || !allowed || !check) return;
    lock.current = true;
    setSaving(true);
    tell(undefined);
    try {
      const r = await receipt(id);
      if (!r || r.id !== id) throw new Error();
      apply(await readOrder(r, true));
      hapticSuccess();
      showToast(t('ჯავშანი გაუქმებულია.', 'Booking cancelled.', 'Заказ отменён.'));
    } catch (e) {
      hapticWarning();
      const definitive = e instanceof ApiError && e.status < 500 && e.status !== 408;
      tell({
        at: item?.at,
        text: definitive
          ? explain(e)
          : t(
              'გაუქმება ვერ გადავამოწმეთ. განაახლეთ ჯავშანი ან დაუკავშირდით ოფისს.',
              'Cancellation could not be verified. Refresh or call the office.',
              'Не удалось проверить отмену. Обновите заказ или позвоните в офис.',
            ),
      });
      await refresh(id);
    } finally {
      ask(undefined);
      setSaving(false);
      lock.current = false;
    }
  }
  return (
    <Page title={label('details')} refreshing={busy} onRefresh={() => void refresh(id)}>
      <View style={[s.split, { marginTop: -8, marginBottom: -4 }]}>
        <Tap style={[s.row, { minHeight: 40, gap: 7 }]} onPress={() => router.replace('/bookings')}>
          <BackArrowIcon size={17} color={ink} />
          <T weight="semi" style={{ fontSize: 14, color: ink }}>{label('trips')}</T>
        </Tap>
        <Tap
          style={[s.row, { minHeight: 40, gap: 7 }]}
          disabled={busy || saving}
          onPress={() => void refresh(id)}
          accessibilityLabel={t('ჯავშნის განახლება', 'Refresh booking', 'Обновить заказ')}
        >
          <RefreshCw size={15} color={green} strokeWidth={2.1} />
          <T style={s.link}>{label('refresh')}</T>
        </Tap>
      </View>
      {!b ? (
        busy ? (
          <ActivityIndicator color={green} />
        ) : (
          <>
            <Tap onPress={() => void refresh(id)} style={s.card}>
              <T>{item?.error ?? t('ჯავშანი ვერ მოიძებნა.', 'Booking not found.', 'Заказ не найден.')}</T>
              <T style={s.link}>{label('refresh')}</T>
            </Tap>
            <PhoneButton />
          </>
        )
      ) : (
        <>
          {stale && (
            <T accessibilityRole="alert" style={s.error}>
              {item.error}
            </T>
          )}
          <View
            style={{
              borderRadius: 22,
              borderWidth: 1,
              borderColor: '#d4e2d5',
              backgroundColor: '#ffffff',
              overflow: 'hidden',
              boxShadow: '0px 10px 26px -8px rgba(6, 58, 34, 0.12)',
            }}
          >
            <View style={{ backgroundColor: green, width: '100%', aspectRatio: 960 / 400, overflow: 'hidden' }}>
              <Image
                source={Number(b.time.slice(0, 2)) >= 19 ? artwork.night : artwork.day}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
              <FloatingCar
                source={artwork.car}
                flip={b.direction === 'gori-tbilisi'}
                floating={b.status === 'waiting' || b.status === 'confirmed'}
              />
            </View>
            <View style={{ backgroundColor: green, paddingHorizontal: 18, paddingVertical: 16, gap: 8 }}>
              <View style={s.split}>
                <T weight="title" style={{ color: '#ffffff', fontSize: 18 }}>
                  {route(b, language)}
                </T>
                <View
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 99,
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                  }}
                >
                  <T weight="bold" style={{ color: green, fontSize: 12.5 }}>
                    №{id}
                  </T>
                </View>
              </View>
              <View style={[s.split, { alignItems: 'baseline' }]}>
                <T weight="title" style={{ fontSize: 27, color: '#ffffff', fontVariant: ['tabular-nums'] }}>
                  {b.time}
                </T>
                <T weight="semi" style={{ color: '#e6f2ea', fontSize: 14.5 }}>
                  {dayLabel(b.date, lang)} {b.date.slice(0, 4)}
                </T>
              </View>
            </View>
            <View style={{ padding: 18, gap: 16 }}>
              <Badge b={b} ended={!!departed} />
              <View style={{ gap: 13 }}>
                {stops(b).map((name, i) => (
                  <View style={[s.row, { gap: 12 }]} key={i}>
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 11,
                        backgroundColor: i ? '#eff3ef' : green,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {i ? (
                        <PinIcon size={17} color={ink} />
                      ) : (
                        <OriginIcon size={17} color="#ffffff" />
                      )}
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T style={{ fontSize: 12.5, color: gray }}>
                        {i
                          ? t('ჩამოსვლა', 'Arrival', 'Прибытие')
                          : b.direction === 'gori-tbilisi'
                            ? t('აყვანის მისამართი', 'Pickup address', 'Адрес подачи')
                            : t('ჩასხდომის ადგილი', 'Pickup stop', 'Место посадки')}
                      </T>
                      <T weight="semi" style={{ fontSize: 15.5, color: ink }}>
                        {name}
                      </T>
                    </View>
                  </View>
                ))}
              </View>
              <View style={{ borderTopWidth: 1, borderColor: line, paddingTop: 14, gap: 11 }}>
                <View style={[s.row, { gap: 12 }]}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 11,
                      backgroundColor: '#eff3ef',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {b.bookingType === 'parcel' ? (
                      <ParcelIcon size={17} color={ink} />
                    ) : b.bookingType === 'whole_car' ? (
                      <CarIcon size={17} color={ink} />
                    ) : (
                      <PassengersIcon size={17} color={ink} />
                    )}
                  </View>
                  <T weight="semi" style={{ flex: 1, fontSize: 14.5, color: ink }}>
                    {summary(b, language)}
                  </T>
                </View>
                <View style={[s.row, { gap: 12 }]}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 11,
                      backgroundColor: '#eff3ef',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <PhoneIcon size={16} color={ink} />
                  </View>
                  <T weight="semi" style={{ fontSize: 14.5, color: ink, fontVariant: ['tabular-nums'] }}>
                    {formatPhone(b.phone)}
                  </T>
                </View>
              </View>
            </View>
          </View>
          {departed && b.status !== 'cancelled' && (
            <T style={s.text}>
              {t('რეისის დრო გავიდა.', 'Departure time has passed.', 'Время отправления прошло.')}
            </T>
          )}
          {!stale && !departed && b.status === 'waiting' && (
            <T style={s.text}>
              {t(
                'განაცხადი მიღებულია. დაელოდეთ ოპერატორის დადასტურებას. მანამდე გაუქმება ნებისმიერ დროს უფასოა.',
                'Request received. Wait for confirmation from the operator. You can cancel for free until then.',
                'Заявка получена. Дождитесь подтверждения оператора. До этого отмена бесплатна.',
              )}
            </T>
          )}
          {b.status === 'confirmed' && allowed && deadline && (
            <View style={s.card}>
              <View style={s.row}>
                <ClockIcon size={19} color={green} />
                <T weight="action">
                  {t('უფასო გაუქმების ბოლო ვადა', 'Free cancellation until', 'Бесплатная отмена до')}
                </T>
              </View>
              <T style={s.title}>{deadlineLabel(deadline)}</T>
              <DeadlineBar deadline={deadline} now={serverNow} />
              <T style={s.text}>
                {t(
                  'საქართველოს დროით. გადახდა ადგილზე.',
                  'Georgia time. Pay on arrival.',
                  'По времени Грузии. Оплата на месте.',
                )}
              </T>
            </View>
          )}
          {b.staffDecision === 'rejected' && (
            <T style={s.text}>
              {t(
                'ოპერატორმა განაცხადი უარყო. შეგიძლიათ აირჩიოთ სხვა რეისი ან დაუკავშირდეთ ოფისს.',
                'The operator declined this request. Choose another trip or call the office.',
                'Оператор отклонил заявку. Выберите другой рейс или позвоните в офис.',
              )}
            </T>
          )}
          {!stale && !departed && b.status === 'confirmed' && !allowed && (
            <T style={s.error}>
              {t(
                'გაუქმების ვადა ამოიწურა. მგზავრობის საფასური გადასახდელია. დაუკავშირდით ოფისს.',
                'The cancellation deadline has passed. The fare is due. Call the office.',
                'Срок отмены истёк. Необходимо оплатить поездку. Позвоните в офис.',
              )}
            </T>
          )}
          {!!message && (
            <T accessibilityRole="alert" style={s.error}>
              {message}
            </T>
          )}
          {allowed &&
            (check ? (
              <View style={[s.card, { borderColor: '#efc7c4', gap: 12 }]}>
                <T weight="title" style={{ color: '#8f251c' }}>
                  {t('ნამდვილად გსურთ ჯავშნის გაუქმება?', 'Cancel this booking?', 'Отменить этот заказ?')}
                </T>
                <T style={s.text}>
                  {route(b, language)} · {dayLabel(b.date, lang)} · {b.time}
                </T>
                <Tap
                  disabled={saving}
                  onPress={cancel}
                  style={{
                    minHeight: 48,
                    borderRadius: 14,
                    backgroundColor: '#b42318',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 16,
                  }}
                >
                  <T weight="title" style={{ color: '#ffffff', fontSize: 15.5 }}>
                    {t('დიახ, გავაუქმო', 'Yes, cancel', 'Да, отменить')}
                  </T>
                </Tap>
                <Tap
                  disabled={saving}
                  style={{
                    minHeight: 46,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: line,
                    backgroundColor: '#ffffff',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onPress={() => ask(undefined)}
                >
                  <T weight="semi" style={{ color: ink, fontSize: 14.5 }}>
                    {t('ჯავშნის დატოვება', 'Keep booking', 'Оставить заказ')}
                  </T>
                </Tap>
              </View>
            ) : (
              <Tap
                onPress={() => {
                  hapticWarning();
                  ask(target);
                }}
                style={[
                  s.card,
                  {
                    borderColor: '#efc7c4',
                    alignItems: 'center',
                    paddingVertical: 14,
                  },
                ]}
              >
                <T weight="action" style={{ color: '#b42318', fontSize: 15 }}>
                  {t('ჯავშნის გაუქმება', 'Cancel booking', 'Отменить заказ')}
                </T>
              </Tap>
            ))}
          <Tap
            style={[s.row, { minHeight: 46, justifyContent: 'center' }]}
            onPress={() => router.navigate('/')}
          >
            <T style={s.link}>{t('ახალი განაცხადი', 'New booking', 'Новый заказ')}</T>
          </Tap>
          <CopyLink id={id} />
          <PhoneButton />
        </>
      )}
    </Page>
  );
}
