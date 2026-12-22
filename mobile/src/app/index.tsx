import { useEffect, useId, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  View,
  Text,
  TextInput,
  Platform,
  Keyboard,
  type TextStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Plus, Minus } from 'lucide-react-native';
import { ArrowIcon, ChevronDownIcon, ChevronRightIcon, PinIcon, ReuseIcon, ShieldIcon } from '../Icons';
import { randomUUID } from 'expo-crypto';
import { normalizePhone } from '../../../shared/phone';
import { ApiError, createOrder, livePreview, type Service, type Attempt } from '../api';
import { save, pending, stage, readContact, writeContact } from '../vault';
import { dayLabel, useSchedule } from '../schedule';
import { Button, PhoneButton, T, Tap, s, green, pine, ink, gray, line } from '../ui';
import { useOrders } from '../orders';
import { enablePush } from '../push';
import { useLanguage } from '../language';
import { useToast } from '../Toast';
import { hapticSelect, hapticSuccess, hapticWarning, SPRING_PILL, SPRING_POP } from '../haptics';
import {
  BookButton,
  Choice,
  Cover,
  Gradient,
  ShimmerSlots,
  StaggerSlot,
  Tick,
  center,
  lift,
  paper,
  row,
  useShake,
  useSize,
} from '../Journey';
import { PhoneField, parsePhone, phoneValue } from '../PhoneField';
import { Services } from '../ServiceArt';

export default function Home() {
  const [seats, count] = useState(1);
  const [kind, type] = useState<Service>('passenger');
  const q = useSchedule({ kind, seats });
  const { lang, label, t } = useLanguage();
  const showToast = useToast();
  const reduce = useReducedMotion();
  const { small, u, w } = useSize();
  const insets = useSafeAreaInsets();
  const [androidKbdPad, setAndroidKbdPad] = useState(0);
  const [reverse, direction] = useState(false);
  const [focused, focus] = useState(false);
  const ka = lang === 'ka';
  const storageError = t(
    'დაცული საცავი მიუწვდომელია.',
    'Secure storage is unavailable.',
    'Защищённое хранилище недоступно.',
  );
  const { orders, open, refresh, apply } = useOrders();
  const previous = orders.find(
    ({ data, error }) =>
      !error &&
      data?.booking.direction === 'gori-tbilisi' &&
      data.booking.goriAddress?.trim() &&
      normalizePhone(data.booking.phone),
  )?.data?.booking;

  const [policy, showPolicy] = useState(false);
  const [phone, setPhone] = useState(() => parsePhone(''));
  const [address, setAddress] = useState('');
  const [luggage, bag] = useState(false);
  const [dog, pet] = useState(false);
  const [error, report] = useState('');
  const [retry, setRetry] = useState<Attempt | null>(null);
  const [busy, wait] = useState(false);
  const [ready, loaded] = useState(false);
  const lock = useRef(false);
  const scroll = useRef<Animated.ScrollView>(null);
  const timeScroll = useRef<ScrollView>(null);
  const [timeEndDate, setTimeEndDate] = useState<string | null>(null);
  const timeFadeId = 'tf' + useId().replace(/[^a-z0-9]/gi, '');
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const phoneInput = useRef<TextInput>(null);
  const addressInput = useRef<TextInput>(null);
  const [phoneShake, shakePhone] = useState(0);
  const [addressShake, shakeAddress] = useState(0);
  const addressShakeStyle = useShake(addressShake);
  const [confirmedId, confirm] = useState<number | null>(null);
  const goTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      // On Android edge-to-edge, tabBarHideOnKeyboard hides the tab bar even when
      // a hardware keyboard or minimal IME bar is active, so ensure the sticky CTA
      // always clears the system navigation bar.
      const kbdH = e.endCoordinates?.height ?? 0;
      setAndroidKbdPad(kbdH > insets.bottom + 80 ? 0 : Math.max(insets.bottom, 16));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setAndroidKbdPad(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [insets.bottom]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (goTimer.current) clearTimeout(goTimer.current);
    };
  }, []);

  // Sliding emerald pill state for Route Switcher
  const [trackWidth, setTrackWidth] = useState(0);
  const routeSlide = useSharedValue(0);
  useEffect(() => {
    const target = reverse ? 1 : 0;
    routeSlide.set(reduce ? target : withSpring(target, SPRING_PILL));
  }, [reverse, routeSlide, reduce]);

  // Tactile spring pop for Passenger Counter
  const seatsPop = useSharedValue(1);
  const firstSeats = useRef(true);
  useEffect(() => {
    if (firstSeats.current) {
      firstSeats.current = false;
      return;
    }
    if (reduce) return;
    seatsPop.set(0.76);
    seatsPop.set(withSpring(1, SPRING_POP));
  }, [seats, seatsPop, reduce]);
  const seatsStyle = useAnimatedStyle(() => ({ transform: [{ scale: seatsPop.get() }] }));

  // Policy accordion chevron
  const chevron = useSharedValue(0);
  useEffect(() => {
    chevron.set(reduce ? (policy ? 1 : 0) : withTiming(policy ? 1 : 0, { duration: 180 }));
  }, [policy, chevron, reduce]);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: interpolate(chevron.get(), [0, 1], [0, 180]) + 'deg' }],
  }));

  const [storageFailed, fail] = useState(false);
  const [contactLoaded, setContactLoaded] = useState(false);
  const editedPhone = useRef(false);
  const editedAddress = useRef(false);
  const seededFromHistory = useRef(false);
  useEffect(() => {
    void Promise.all([pending(), readContact().catch(() => null)])
      .then(([saved, contact]) => {
        setRetry(saved);
        if (contact?.phone && !editedPhone.current) setPhone(parsePhone(contact.phone));
        if (contact?.address && !editedAddress.current) setAddress(contact.address);
        setContactLoaded(true);
        loaded(true);
      })
      .catch(() => fail(true));
  }, []);

  // For returning users who already booked before this update, auto-fill once from their latest trip.
  useEffect(() => {
    if (!contactLoaded || seededFromHistory.current || !previous) return;
    seededFromHistory.current = true;
    const nextPhone = !editedPhone.current && !phone.digits ? previous.phone : undefined;
    const nextAddress = !editedAddress.current && !address.trim() ? previous.goriAddress : undefined;
    if (nextPhone) setPhone(parsePhone(nextPhone));
    if (nextAddress) setAddress(nextAddress);
  }, [contactLoaded, previous, phone.digits, address]);

  // Persist phone and address automatically as the user enters or updates them.
  useEffect(() => {
    if (!contactLoaded || (!editedPhone.current && !editedAddress.current)) return;
    const timer = setTimeout(() => {
      const validPhone = phoneValue(phone);
      const cleanAddress = address.trim();
      void writeContact({
        ...(validPhone ? { phone: validPhone } : {}),
        ...(cleanAddress.length >= 3 ? { address: cleanAddress } : {}),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [contactLoaded, phone, address]);

  function reuse() {
    if (!previous) return;
    if (!phone.digits) setPhone(parsePhone(previous.phone));
    if (!address.trim()) setAddress(previous.goriAddress);
    report('');
    showToast(t('წინა მონაცემები შეივსო', 'Previous details filled', 'Прошлые данные заполнены'));
  }

  async function send() {
    if (reverse || livePreview || lock.current || !ready) return;
    report('');
    const number = phoneValue(phone);
    if (!retry) {
      if (q.checking || !q.time || !q.times.includes(q.time) || q.error) {
        report(t('აირჩიეთ გამგზავრების დრო.', 'Choose a departure time.', 'Выберите время отправления.'));
        scroll.current?.scrollTo({ y: 0 });
        return;
      }
      if (!number) {
        report(label(!phone.digits ? 'needPhone' : phone.country === 0 ? 'gePhone' : 'badPhone'));
        phoneInput.current?.focus();
        shakePhone((k) => k + 1);
        hapticWarning();
        return;
      }
      if (address.trim().length < 3) {
        report(label('badAddress'));
        addressInput.current?.focus();
        shakeAddress((k) => k + 1);
        hapticWarning();
        return;
      }
    }
    lock.current = true;
    wait(true);
    Keyboard.dismiss();
    try {
      const attempt: Attempt = retry ?? {
        key: randomUUID(),
        body: {
          direction: 'gori-tbilisi',
          requestedDate: q.date,
          requestedTime: q.time,
          seats: kind === 'passenger' ? seats : 0,
          phone: number!,
          goriAddress: address.trim(),
          bookingType: kind,
          luggage,
          dog,
        },
      };
      if (!retry) await stage(attempt);
      setRetry(attempt);
      const r = await createOrder(attempt);
      // Seed the new ticket immediately so /booking opens in 0ms with zero spinner
      apply({
        booking: {
          id: r.id,
          date: attempt.body.requestedDate,
          time: attempt.body.requestedTime,
          direction: attempt.body.direction,
          seats: attempt.body.seats,
          bookingType: attempt.body.bookingType,
          luggage: attempt.body.luggage,
          dog: attempt.body.dog,
          phone: attempt.body.phone,
          goriAddress: attempt.body.goriAddress,
          pickupStopName: null,
          didubeName: q.terminal || 'დიდუბე',
          didubeAddress: '',
          status: 'waiting',
        },
        serverNow: new Date().toISOString(),
        cancellation: { allowed: true, reason: null, deadline: null },
      });
      await save(r);
      void writeContact({ phone: attempt.body.phone, address: attempt.body.goriAddress }).catch(() => {});
      setRetry(null);
      q.setTime('');
      if (q.days) q.choose(q.days.today);
      type('passenger');
      pet(false);
      bag(false);
      count(1);

      scroll.current?.scrollTo({ y: 0, animated: false });
      showPolicy(false);
      showToast(t(`განაცხადი გაიგზავნა · №${r.id}`, `Request sent · #${r.id}`, `Заявка отправлена · №${r.id}`));
      hapticSuccess();
      if (!mounted.current) return;
      confirm(r.id);
      if (goTimer.current) clearTimeout(goTimer.current);
      goTimer.current = setTimeout(() => {
        goTimer.current = null;
        if (!mounted.current) return;
        confirm(null);
        open(r.id);
      }, 180);
      void enablePush([r], true, () => void refresh(r.id, true), lang).catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)) {
        try {
          if (retry) {
            const body = retry.body;
            setPhone(parsePhone(body.phone));
            setAddress(body.goriAddress);
            count(body.bookingType === 'passenger' ? body.seats : 1);
            bag(body.luggage);
            pet(body.dog);
            type(body.bookingType);
          }
          await stage(null);
          setRetry(null);
          report(
            lang === 'ka'
              ? e.message
              : t(
                  '',
                  'Your request was declined. Check your details and the schedule.',
                  'Заявка не принята. Проверьте данные и расписание.',
                ),
          );
          q.refresh();
        } catch {
          report(storageError);
        }
      } else if (e instanceof ApiError && e.status === 429) {
        report(
          t(
            'ძალიან ბევრი მცდელობაა. ცოტა ხანში ხელახლა სცადეთ ამავე განაცხადის გაგზავნა.',
            'Too many attempts. Retry this request later.',
            'Слишком много попыток. Повторите эту заявку позже.',
          ),
        );
      } else
        report(
          t(
            'კავშირი შეფერხდა. განაცხადი შესაძლოა უკვე მიღებულია. გადაამოწმეთ იმავე განაცხადის გაგზავნა.',
            'Connection lost. Retry this request to check if it was received.',
            'Связь прервалась. Повторите заявку, чтобы проверить её статус.',
          ),
        );
    } finally {
      wait(false);
      lock.current = false;
    }
  }

  const font: TextStyle = {
    fontFamily: ka ? 'BPG' : 'InterBold',
    color: pine,
    letterSpacing: ka ? 0.15 : -0.15,
    includeFontPadding: false,
  };
  const section = Math.max(15, 16 * u);
  const fieldHeight = Math.max(50, 52 * u);

  function heading(text: string, right?: string) {
    return (
      <View style={[row, { justifyContent: 'space-between', marginBottom: Math.max(7, 8 * u) }]}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.25}
          style={[
            font,
            {
              color: '#3a5445',
              fontSize: ka ? Math.max(11.8, 12.6 * u) : Math.max(13, 14 * u),
              lineHeight: Math.max(16, 18 * u),
              letterSpacing: ka ? 0.35 : -0.1,
              marginLeft: 2 * u,
            },
          ]}
        >
          {text}
        </Text>
        {!!right && (
          <View
            style={{
              backgroundColor: '#ffffff',
              borderWidth: 1,
              borderColor: '#d9e3d8',
              borderRadius: 99,
              paddingHorizontal: 10,
              paddingVertical: 3,
            }}
          >
            <Text style={{ fontFamily: 'FiraGOSemi', fontSize: 11.5, color: ink }}>{right}</Text>
          </View>
        )}
      </View>
    );
  }

  const sheetPadX = (small ? 16 : 19) * u;
  const slotWidth = Math.max(74, 80 * u);
  const slotGap = 8 * u;

  const timeAtEnd = timeEndDate === q.date;

  useEffect(() => {
    timeScroll.current?.scrollTo({ x: 0, animated: false });
  }, [q.date]);

  const noTrips = !q.error && !q.checking && !q.times.length && !q.loading;
  const routeHeight = Math.max(44, 46 * u);
  const trackPad = 4 * u;
  const pillWidth = Math.max(0, (trackWidth - 2 - trackPad * 2) / 2);
  const showOrder = !reverse && (!retry || busy);
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(routeSlide.get(), [0, 1], [0, pillWidth]) }],
  }));
  const enter = reduce ? undefined : FadeInDown.duration(180);

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: paper }}>
      <KeyboardAvoidingView
        style={{ flex: 1, width: w, alignSelf: 'center', backgroundColor: paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          scrollEventThrottle={16}
          onScroll={onScroll}
          style={{ backgroundColor: paper }}
          contentContainerStyle={{ flexGrow: 1, backgroundColor: paper }}
        >
          <Cover scrollY={scrollY} />
          <View
            style={{
              flexGrow: 1,
              marginTop: -24 * u,
              backgroundColor: paper,
              borderTopLeftRadius: 28 * u,
              borderTopRightRadius: 28 * u,
              paddingTop: 18 * u,
              paddingHorizontal: sheetPadX,
              paddingBottom: 20,
              boxShadow: '0px -8px 22px rgba(5, 44, 24, 0.12)',
            }}
          >

            {retry && !busy ? (
              <View style={s.card}>
                <T weight="title">{t('გასაგზავნი განაცხადი', 'Pending request', 'Заявка в ожидании')}</T>
                <T>
                  {label('gori')} → {label('tbilisi')} · {retry.body.requestedDate} · {retry.body.requestedTime}
                </T>
                <T>{retry.body.goriAddress}</T>
                <T style={s.text}>
                  {t(
                    'ხელახლა ცდისას იგივე განაცხადი გაიგზავნება. უკვე მიღებული ჯავშანი არ გაორმაგდება.',
                    'Retrying checks the same request without creating a duplicate.',
                    'Повторная отправка проверит ту же заявку без дублирования.',
                  )}
                </T>
                {!!error && (
                  <T accessibilityRole="alert" style={s.error}>
                    {error}
                  </T>
                )}
                <Button title={label('retry')} disabled={livePreview || !ready} press={send} />
              </View>
            ) : (
              <View pointerEvents={busy ? 'none' : 'auto'}>
                {/* Recessed segmented route track with spring-sliding emerald indicator */}
                {heading(label('route'))}
                <View
                  onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
                  style={[
                    row,
                    {
                      padding: trackPad,
                      borderRadius: 18 * u,
                      backgroundColor: '#e6efe5',
                      borderWidth: 1,
                      borderColor: '#d7e4d5',
                      position: 'relative',
                    },
                  ]}
                >
                  {pillWidth > 0 && (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        {
                          position: 'absolute',
                          top: trackPad,
                          left: trackPad,
                          width: pillWidth,
                          height: routeHeight,
                          borderRadius: 14 * u,
                          overflow: 'hidden',
                          boxShadow: '0px 6px 14px -4px rgba(6, 72, 37, 0.34)',
                        },
                        pillStyle,
                      ]}
                    >
                      <Gradient tone="leaf" radius={14 * u} />
                    </Animated.View>
                  )}
                  {[false, true].map((back) => {
                    const active = reverse === back;
                    const color = active ? '#ffffff' : '#264030';
                    const style: TextStyle = {
                      ...font,
                      color,
                      fontSize: Math.max(ka ? 11.2 : 13, (ka ? 12.8 : 14.4) * u),
                    };
                    return (
                      <Tap
                        key={String(back)}
                        accessibilityLabel={label(back ? 'fromTbilisi' : 'fromGori')}
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          if (back !== reverse) hapticSelect();
                          direction(back);
                          report('');
                          Keyboard.dismiss();
                        }}
                        style={[
                          row,
                          center,
                          {
                            width: '50%',
                            height: routeHeight,
                            gap: 4 * u,
                            paddingLeft: 8 * u,
                            paddingRight: active ? 28 * u : 8 * u,
                          },
                        ]}
                      >
                        <Text style={style} maxFontSizeMultiplier={1.05} numberOfLines={1} adjustsFontSizeToFit>
                          {label(back ? 'tbilisi' : 'gori')}
                        </Text>
                        <View>
                          <ArrowIcon size={15 * u} color={active ? '#ffffff' : '#4d6155'} />
                        </View>
                        <Text style={style} maxFontSizeMultiplier={1.05} numberOfLines={1} adjustsFontSizeToFit>
                          {label(back ? 'gori' : 'tbilisi')}
                        </Text>
                        {active && (
                          <View style={{ position: 'absolute', right: 9 * u }}>
                            <Tick u={u} white size={16} />
                          </View>
                        )}
                      </Tap>
                    );
                  })}
                </View>

                <View>
                <Animated.View key={reverse ? 'office' : 'form'} entering={enter}>
                {reverse ? (
                  <View style={[s.card, { marginTop: 16 }]}>
                    <T weight="title">
                      {label('tbilisi')} → {label('gori')}
                    </T>
                    <T style={s.text}>{label('toBook')}</T>
                    <PhoneButton />
                  </View>
                ) : (
                  <>
                    {/* Date & Passengers tactile tiles */}
                    <View style={[row, { alignItems: 'flex-start', marginTop: section, gap: 10 * u }]}>
                      <View style={{ flex: 1.38 }}>
                        {heading(label('date'))}
                        <View style={[row, { gap: 7 * u }]}>
                          {(['today', 'tomorrow'] as const).map((day) => {
                            const date = q.days?.[day];
                            const active = date ? date === q.date : day === 'today';
                            return (
                              <Choice
                                key={day}
                                tone="leaf"
                                radius={15 * u}
                                active={active}
                                disabled={!date}
                                accessibilityLabel={label(day) + (date ? ' · ' + dayLabel(date, lang) : '')}
                                onPress={() => {
                                  if (date && !active) hapticSelect();
                                  if (date) q.choose(date);
                                  report('');
                                }}
                                style={{
                                  flex: 1,
                                  height: Math.max(54, 56 * u),
                                  flexDirection: 'column',
                                  paddingHorizontal: 6 * u,
                                  gap: 2,
                                }}
                              >
                                <Text
                                  maxFontSizeMultiplier={1.07}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  style={[
                                    font,
                                    {
                                      color: active ? '#ffffff' : ink,
                                      fontSize: Math.max(11.5, (ka ? 13.2 : 13.8) * u),
                                    },
                                  ]}
                                >
                                  {label(day)}
                                </Text>
                                {date && (
                                  <Text
                                    maxFontSizeMultiplier={1.05}
                                    numberOfLines={1}
                                    style={{
                                      fontFamily: 'FiraGO',
                                      fontSize: Math.max(10.5, 11.5 * u),
                                      color: active ? '#d8f3df' : gray,
                                    }}
                                  >
                                    {dayLabel(date, lang)}
                                  </Text>
                                )}
                              </Choice>
                            );
                          })}
                        </View>
                      </View>

                      <View style={{ flex: 0.92 }}>
                        {heading(label('passengers'))}
                        <View
                          style={[
                            row,
                            lift,
                            {
                              justifyContent: 'space-between',
                              height: Math.max(54, 56 * u),
                              borderRadius: 15 * u,
                              paddingHorizontal: 8 * u,
                            },
                          ]}
                        >
                          {kind === 'passenger' ? (
                            <>
                              <Tap
                                style={[
                                  center,
                                  {
                                    borderRadius: 20,
                                    backgroundColor: '#eff2ef',
                                    width: Math.max(30, 32 * u),
                                    height: Math.max(30, 32 * u),
                                    borderWidth: 1,
                                    borderColor: '#d9e1da',
                                  },
                                ]}
                                hitSlop={6}
                                haptic="select"
                                accessibilityLabel={label('less')}
                                disabled={seats === 1}
                                onPress={() => count(seats - 1)}
                              >
                                <Minus size={15 * u} color={ink} strokeWidth={2.2} />
                              </Tap>
                              <Animated.Text
                                accessibilityLiveRegion="polite"
                                maxFontSizeMultiplier={1.2}
                                style={[
                                  {
                                    fontFamily: 'InterBold',
                                    color: pine,
                                    fontSize: Math.max(18, 20 * u),
                                    fontVariant: ['tabular-nums'],
                                  },
                                  seatsStyle,
                                ]}
                              >
                                {seats}
                              </Animated.Text>
                              <Tap
                                style={[
                                  center,
                                  {
                                    borderRadius: 20,
                                    backgroundColor: green,
                                    width: Math.max(30, 32 * u),
                                    height: Math.max(30, 32 * u),
                                  },
                                ]}
                                hitSlop={6}
                                haptic="select"
                                accessibilityLabel={label('more')}
                                disabled={seats === 8}
                                onPress={() => count(seats + 1)}
                              >
                                <Plus size={15 * u} color="#ffffff" strokeWidth={2.4} />
                              </Tap>
                            </>
                          ) : (
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[
                                font,
                                { flex: 1, color: green, fontSize: Math.max(10.5, 11.8 * u), textAlign: 'center' },
                              ]}
                            >
                              {label(kind === 'parcel' ? 'parcel' : 'car')}
                            </Text>
                          )}
                        </View>
                      </View>
                    </View>

                    {/* Single-row horizontal time slots strip with peek + fade cue */}
                    <View style={{ marginTop: section }}>
                      {heading(
                        label('time'),
                        q.times.length > 0
                          ? q.times.length +
                            t(
                              ' რეისი',
                              q.times.length === 1 ? ' trip' : ' trips',
                              q.times.length % 10 === 1 && q.times.length % 100 !== 11
                                ? ' рейс'
                                : [2, 3, 4].includes(q.times.length % 10) && ![12, 13, 14].includes(q.times.length % 100)
                                  ? ' рейса'
                                  : ' рейсов',
                            )
                          : undefined,
                      )}
                      {q.loading && !q.times.length ? (
                        <ShimmerSlots u={u} />
                      ) : q.times.length > 0 ? (
                        <View style={{ marginHorizontal: -sheetPadX, position: 'relative' }}>
                          <ScrollView
                            ref={timeScroll}
                            horizontal
                            nestedScrollEnabled
                            directionalLockEnabled
                            showsHorizontalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                            decelerationRate="fast"
                            scrollEventThrottle={16}
                            onScroll={(e) => {
                              const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
                              const atEnd = contentOffset.x + layoutMeasurement.width >= contentSize.width - 12;
                              setTimeEndDate(atEnd ? q.date : null);
                            }}
                            contentContainerStyle={{
                              paddingHorizontal: sheetPadX,
                              paddingVertical: 4,
                              gap: slotGap,
                            }}
                          >
                            {q.times.map((time, idx) => {
                              const active = time === q.time;
                              return (
                                <StaggerSlot key={`${q.date}-${time}`} index={idx} width={slotWidth}>
                                  <Choice
                                    accessibilityLabel={time}
                                    active={active}
                                    disabled={q.checking}
                                    tone="hour"
                                    radius={14 * u}
                                    onPress={() => {
                                      if (!active) hapticSelect();
                                      q.setTime(time);
                                      report('');
                                      const targetX = Math.max(0, idx * (slotWidth + slotGap) - slotWidth);
                                      timeScroll.current?.scrollTo({ x: targetX, animated: !reduce });
                                    }}
                                    style={{ width: '100%', height: Math.max(44, 46 * u) }}
                                  >
                                    <Text
                                      maxFontSizeMultiplier={1.2}
                                      style={{
                                        fontFamily: 'InterBold',
                                        color: active ? 'white' : '#183324',
                                        fontSize: Math.max(14.5, 15.5 * u),
                                        fontVariant: ['tabular-nums'],
                                      }}
                                    >
                                      {time}
                                    </Text>
                                  </Choice>
                                </StaggerSlot>
                              );
                            })}
                          </ScrollView>
                          {q.times.length > 4 && !timeAtEnd && (
                            <View
                              pointerEvents="none"
                              style={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                right: 0,
                                width: 32 * u,
                              }}
                            >
                              <Svg width="100%" height="100%">
                                <Defs>
                                  <SvgGradient id={timeFadeId} x1="0%" y1="0%" x2="100%" y2="0%">
                                    <Stop offset="0%" stopColor={paper} stopOpacity={0} />
                                    <Stop offset="100%" stopColor={paper} stopOpacity={0.96} />
                                  </SvgGradient>
                                </Defs>
                                <Rect width="100%" height="100%" fill={`url(#${timeFadeId})`} />
                              </Svg>
                            </View>
                          )}
                        </View>
                      ) : null}
                      {!!q.notice && (
                        <T accessibilityRole="alert" style={[s.text, { marginTop: 8, fontSize: 13 }]}>
                          {t(
                            q.notice,
                            'The schedule changed. Choose a time again.',
                            'Расписание изменилось. Выберите время заново.',
                          )}
                        </T>
                      )}
                      {!!q.error && (
                        <Tap
                          accessibilityLabel={label('schedule')}
                          onPress={q.refresh}
                          style={[
                            s.card,
                            { marginTop: 8, backgroundColor: '#fff5f2', borderColor: '#f0cdc2', padding: 14 },
                          ]}
                        >
                          <T accessibilityRole="alert" style={s.error}>
                            {t(
                              q.error,
                              'Unable to verify the schedule. Check your connection.',
                              'Не удалось проверить расписание. Проверьте подключение.',
                            )}
                          </T>
                          <T style={s.link}>{label('refresh')}</T>
                        </Tap>
                      )}
                      {noTrips && (
                        <View style={[s.card, { marginTop: 8 }]}>
                          <T style={[s.text, { textAlign: 'center' }]}>
                            {t(
                              'ამ დღისთვის თავისუფალი რეისი აღარ არის.',
                              'No more departures on this date.',
                              'На этот день рейсов больше нет.',
                            )}
                          </T>
                          <PhoneButton />
                        </View>
                      )}
                    </View>

                    {previous && (!phone.digits || !address.trim()) && (
                      <Tap
                        accessibilityLabel={label('previous')}
                        onPress={reuse}
                        style={[
                          row,
                          lift,
                          {
                            gap: 10,
                            marginTop: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                            borderRadius: 14,
                            backgroundColor: '#ffffff',
                            borderWidth: 1,
                            borderColor: '#d8e3d8',
                          },
                        ]}
                      >
                        <View
                          style={[
                            center,
                            { width: 28, height: 28, borderRadius: 14, backgroundColor: green },
                          ]}
                        >
                          <ReuseIcon size={14} color="#ffffff" />
                        </View>
                        <T weight="semi" style={{ flex: 1, fontSize: 13.8, color: ink }}>
                          {label('previous')}
                        </T>
                        <ChevronRightIcon size={16} color={gray} />
                      </Tap>
                    )}

                    {/* Phone input */}
                    <View style={{ marginTop: section }}>
                      {heading(label('phone'))}
                      <PhoneField
                        value={phone}
                        onChange={(v) => {
                          editedPhone.current = true;
                          setPhone(v);
                          report('');
                        }}
                        input={phoneInput}
                        shakeKey={phoneShake}
                        next={() => addressInput.current?.focus()}
                      />
                    </View>

                    {/* Address input */}
                    <View style={{ marginTop: section }}>
                      {heading(label('address'))}
                      <Animated.View
                        style={[
                          row,
                          lift,
                          {
                            height: fieldHeight,
                            borderRadius: 15 * u,
                            borderWidth: focused ? 1.6 : 1,
                            borderColor: focused ? green : line,
                            paddingHorizontal: (small ? 12 : 15) * u,
                            gap: 11 * u,
                          },
                          addressShakeStyle,
                        ]}
                      >
                        <View
                          style={[
                            center,
                            {
                              width: 30 * u,
                              height: 30 * u,
                              borderRadius: 10 * u,
                              backgroundColor: focused ? green : '#eff2ef',
                            },
                          ]}
                        >
                          <PinIcon size={16 * u} color={focused ? '#ffffff' : '#32453a'} />
                        </View>
                        <TextInput
                          ref={addressInput}
                          accessibilityLabel={label('address')}
                          placeholder={label('addressHint')}
                          onFocus={() => focus(true)}
                          onBlur={() => focus(false)}
                          placeholderTextColor="#7b8d80"
                          selectionColor={green}
                          value={address}
                          onChangeText={(v) => {
                            editedAddress.current = true;
                            setAddress(v);
                            report('');
                          }}
                          maxLength={140}
                          autoComplete="street-address"
                          returnKeyType="done"
                          style={{
                            flex: 1,
                            height: '100%',
                            paddingVertical: 0,
                            color: ink,
                            fontFamily: 'FiraGO',
                            fontSize: 15.5,
                          }}
                        />
                      </Animated.View>
                    </View>

                    {/* Illustrated 3D services */}
                    <View style={{ marginTop: section }}>
                      {heading(label('extras'))}
                      <Services {...{ luggage, dog, kind, bag, pet, type }} />
                    </View>

                    {/* Cancellation policy accordion — auto-scrolls into view when opened */}
                    <Tap
                      accessibilityState={{ expanded: policy }}
                      onPress={() => {
                        const next = !policy;
                        showPolicy(next);
                        if (next) {
                          setTimeout(() => scroll.current?.scrollToEnd({ animated: !reduce }), 110);
                        }
                      }}
                      style={[row, center, { gap: 6, minHeight: 40, marginTop: 8 }]}
                    >
                      <ShieldIcon size={16} color={pine} />
                      <T weight="semi" style={{ fontSize: 13, color: pine }}>{label('policy')}</T>
                      <Animated.View style={chevronStyle}>
                        <ChevronDownIcon size={14} color={pine} />
                      </Animated.View>
                    </Tap>
                    {policy && (
                      <Animated.View entering={enter}>
                        <View style={[s.card, { padding: 14, marginTop: 4 }]}>
                          <T style={[s.text, { fontSize: 13 }]}>{label('policyText')}</T>
                        </View>
                      </Animated.View>
                    )}
                  </>
                )}
                </Animated.View>
                </View>
              </View>
            )}
          </View>
        </Animated.ScrollView>

        {showOrder && (
          <View
            style={{
              paddingHorizontal: Math.max(14, 16 * u),
              paddingTop: 10,
              paddingBottom: 10 + androidKbdPad,
              backgroundColor: '#ffffff',
              borderTopWidth: 1,
              borderTopColor: line,
              boxShadow: '0px -6px 18px rgba(6, 58, 34, 0.06)',
            }}
          >
            {(!!error || storageFailed) && (
              <View
                style={{
                  marginBottom: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  backgroundColor: '#fff3ef',
                  borderWidth: 1,
                  borderColor: '#f0cdc2',
                }}
              >
                <T accessibilityRole="alert" style={[s.error, { fontSize: 13.5, textAlign: 'center' }]}>
                  {storageFailed ? storageError : error}
                </T>
              </View>
            )}
            <BookButton
              busy={busy}
              disabled={livePreview || busy || !ready || q.checking || !!q.error || !q.times.length}
              title={livePreview ? t('მხოლოდ ნახვა', 'View only', 'Только просмотр') : undefined}
              send={send}
              confirmedId={confirmedId}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
