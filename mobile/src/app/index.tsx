import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  View,
  Text,
  TextInput,
  Platform,
  Keyboard,
  ActivityIndicator,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowRight,
  MapPin,
  Plus,
  Minus,
  History,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { normalizePhone } from '../../../shared/phone';
import { ApiError, createOrder, livePreview, type Service, type Attempt } from '../api';
import { save, pending, stage } from '../vault';
import { dayLabel, useSchedule } from '../schedule';
import { Button, PhoneButton, T, Tap, s, green, pine, ink, gray, line, cardBorder } from '../ui';
import { useOrders } from '../orders';
import { enablePush } from '../push';
import { useLanguage } from '../language';
import { BookButton, Choice, Cover, Tick, center, paper, row, useSize } from '../Journey';
import { PhoneField, parsePhone, phoneValue } from '../PhoneField';
import { Services } from '../ServiceArt';

export default function Home() {
  const q = useSchedule();
  const { lang, label, t } = useLanguage();
  const { u, w } = useSize();
  const [reverse, direction] = useState(false);
  const [focused, focus] = useState(false);
  const ka = lang === 'ka';
  const storageError = t(
    'დაცული საცავი მიუწვდომელია.',
    'Secure storage is unavailable.',
    'Защищённое хранилище недоступно.',
  );
  const { orders, open, refresh } = useOrders();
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
  const [seats, count] = useState(1);
  const [luggage, bag] = useState(false);
  const [dog, pet] = useState(false);
  const [kind, type] = useState<Service>('passenger');
  const [error, report] = useState('');
  const [retry, setRetry] = useState<Attempt | null>(null);
  const [busy, wait] = useState(false);
  const [ready, loaded] = useState(false);
  const lock = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const phoneInput = useRef<TextInput>(null);
  const addressInput = useRef<TextInput>(null);

  const [storageFailed, fail] = useState(false);
  useEffect(() => {
    void pending()
      .then((saved) => {
        setRetry(saved);
        loaded(true);
      })
      .catch(() => fail(true));
  }, []);

  function reuse() {
    if (!previous) return;
    if (!phone.digits) setPhone(parsePhone(previous.phone));
    if (!address.trim()) setAddress(previous.goriAddress);
    report('');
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
        return;
      }
      if (address.trim().length < 3) {
        report(label('badAddress'));
        addressInput.current?.focus();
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
      await save(r);
      setRetry(null);
      q.setTime('');
      if (q.days) q.choose(q.days.today);
      type('passenger');
      pet(false);
      bag(false);
      count(1);
      setAddress('');
      setPhone(parsePhone(''));

      scroll.current?.scrollTo({ y: 0, animated: false });
      showPolicy(false);
      open(r.id);
      void enablePush([r], true, () => void refresh(r.id)).catch(() => {});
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

  const labelStyle: TextStyle = {
    fontFamily: ka ? 'FiraGOSemi' : 'InterBold',
    color: '#203a2c',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 7,
  };

  function heading(text: string) {
    return (
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.25} style={labelStyle}>
        {text}
      </Text>
    );
  }

  const noTrips = !q.error && !q.checking && !q.times.length;
  const showOrder = !reverse && (!retry || busy);

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: paper }}>
      <KeyboardAvoidingView
        style={{ flex: 1, width: w, alignSelf: 'center', backgroundColor: paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator
          contentContainerStyle={{ flexGrow: 1, backgroundColor: paper, paddingBottom: 18 }}
        >
          <Cover />

          {/* Hero banner matching .public-hero on https://green-taxi.ge */}
          <View style={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 14 }}>
            <Text style={{ fontFamily: 'FiraGOSemi', fontSize: 12.5, color: '#597360', marginBottom: 4 }}>
              {t('საქალაქთაშორისო რეისი · მინივენი', 'Intercity transfer · Minivan', 'Междугородний рейс · Минивэн')}
            </Text>
            <View style={[row, { gap: 10 }]}>
              <Text
                style={{
                  fontFamily: ka ? 'FiraGOBold' : 'InterBold',
                  fontSize: 25,
                  lineHeight: 33,
                  letterSpacing: -0.5,
                  color: pine,
                }}
              >
                {label(reverse ? 'tbilisi' : 'gori')}
              </Text>
              <ArrowRight size={22} color="#6ca63b" strokeWidth={2.5} />
              <Text
                style={{
                  fontFamily: ka ? 'FiraGOBold' : 'InterBold',
                  fontSize: 25,
                  lineHeight: 33,
                  letterSpacing: -0.5,
                  color: pine,
                }}
              >
                {label(reverse ? 'gori' : 'tbilisi')}
              </Text>
            </View>
            <Text style={{ fontFamily: 'FiraGO', fontSize: 13.5, lineHeight: 20, color: gray, marginTop: 4 }}>
              {t(
                'აირჩიეთ დღე და დრო — ოპერატორი დაგიდასტურებთ ჯავშანს.',
                'Choose a date and time — an operator will confirm your trip.',
                'Выберите дату и время — оператор подтвердит ваш заказ.',
              )}
            </Text>
          </View>

          {/* Main Booking Card matching .booking-card on https://green-taxi.ge */}
          <View style={{ paddingHorizontal: 14 }}>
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
              <View
                pointerEvents={busy ? 'none' : 'auto'}
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 17,
                  borderWidth: 1,
                  borderColor: cardBorder,
                  padding: 16,
                  gap: 18,
                  boxShadow: '0px 10px 26px rgba(18, 59, 33, 0.06)',
                }}
              >
                {/* Route selector matching .booking-route */}
                <View>
                  {heading(label('route'))}
                  <View
                    style={[
                      row,
                      {
                        gap: 8,
                        padding: 6,
                        backgroundColor: '#f0f6ee',
                        borderWidth: 1,
                        borderColor: '#d7e4d1',
                        borderRadius: 12,
                      },
                    ]}
                  >
                    {[false, true].map((back) => {
                      const active = reverse === back;
                      const color = active ? '#ffffff' : ink;
                      const style: TextStyle = {
                        fontFamily: ka ? 'FiraGOSemi' : 'InterBold',
                        color,
                        fontSize: 13.5,
                      };
                      return (
                        <Choice
                          key={String(back)}
                          active={active}
                          accessibilityLabel={label(back ? 'fromTbilisi' : 'fromGori')}
                          onPress={() => {
                            direction(back);
                            report('');
                            Keyboard.dismiss();
                          }}
                          style={{
                            flex: 1,
                            minHeight: 42,
                            borderRadius: 9,
                            gap: 4,
                            paddingHorizontal: 8,
                            borderWidth: active ? 1 : 0,
                            backgroundColor: active ? green : 'transparent',
                          }}
                        >
                          <Text style={style} maxFontSizeMultiplier={1.08} numberOfLines={1} adjustsFontSizeToFit>
                            {label(back ? 'tbilisi' : 'gori')}
                          </Text>
                          <ArrowRight size={14} strokeWidth={2.3} color={active ? '#d9f0df' : '#6d956b'} />
                          <Text style={style} maxFontSizeMultiplier={1.08} numberOfLines={1} adjustsFontSizeToFit>
                            {label(back ? 'gori' : 'tbilisi')}
                          </Text>
                          {active && <Tick u={u} white size={17} />}
                        </Choice>
                      );
                    })}
                  </View>
                </View>

                {reverse ? (
                  <View
                    style={{
                      backgroundColor: '#f5f8f3',
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: line,
                      padding: 16,
                      gap: 12,
                    }}
                  >
                    <T weight="title">
                      {label('tbilisi')} → {label('gori')}
                    </T>
                    <T style={s.text}>{label('toBook')}</T>
                    <PhoneButton />
                  </View>
                ) : (
                  <>
                    {/* Day & Passengers row matching .booking-day-and-seats */}
                    <View style={[row, { alignItems: 'flex-start', gap: 12 }]}>
                      <View style={{ flex: 1.35 }}>
                        {heading(label('date'))}
                        <View style={[row, { gap: 8 }]}>
                          {(['today', 'tomorrow'] as const).map((day) => {
                            const date = q.days?.[day];
                            const active = date ? date === q.date : day === 'today';
                            return (
                              <Choice
                                key={day}
                                tone="pale"
                                active={active}
                                disabled={!date}
                                accessibilityLabel={label(day) + (date ? ' · ' + dayLabel(date, lang) : '')}
                                onPress={() => {
                                  if (date) q.choose(date);
                                  report('');
                                }}
                                style={{
                                  flex: 1,
                                  minHeight: 56,
                                  borderRadius: 10,
                                  flexDirection: 'column',
                                  paddingVertical: 6,
                                  paddingHorizontal: 6,
                                  gap: 2,
                                }}
                              >
                                <Text
                                  maxFontSizeMultiplier={1.08}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  style={{
                                    fontFamily: ka ? 'FiraGOBold' : 'InterBold',
                                    fontSize: 14.5,
                                    color: active ? green : ink,
                                  }}
                                >
                                  {label(day)}
                                </Text>
                                {date && (
                                  <Text
                                    maxFontSizeMultiplier={1.05}
                                    numberOfLines={1}
                                    style={{
                                      fontFamily: 'FiraGO',
                                      fontSize: 11.5,
                                      color: active ? '#256b54' : gray,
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

                      <View style={{ flex: 0.9 }}>
                        {heading(label('passengers'))}
                        <View
                          style={[
                            row,
                            {
                              height: 56,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: '#cbd9ce',
                              backgroundColor: '#ffffff',
                              overflow: 'hidden',
                            },
                          ]}
                        >
                          {kind === 'passenger' ? (
                            <>
                              <Tap
                                style={[
                                  center,
                                  {
                                    flex: 1,
                                    height: '100%',
                                    backgroundColor: '#f8fbf6',
                                  },
                                ]}
                                hitSlop={4}
                                accessibilityLabel={label('less')}
                                disabled={seats === 1}
                                onPress={() => count(seats - 1)}
                              >
                                <Minus size={16} color="#146342" strokeWidth={2.4} />
                              </Tap>
                              <View
                                style={[
                                  center,
                                  {
                                    flex: 1,
                                    height: '100%',
                                    borderLeftWidth: 1,
                                    borderRightWidth: 1,
                                    borderColor: '#dbe5da',
                                  },
                                ]}
                              >
                                <Text
                                  accessibilityLiveRegion="polite"
                                  maxFontSizeMultiplier={1.2}
                                  style={{
                                    fontFamily: 'InterBold',
                                    color: ink,
                                    fontSize: 19,
                                  }}
                                >
                                  {seats}
                                </Text>
                              </View>
                              <Tap
                                style={[
                                  center,
                                  {
                                    flex: 1,
                                    height: '100%',
                                    backgroundColor: '#f8fbf6',
                                  },
                                ]}
                                hitSlop={4}
                                accessibilityLabel={label('more')}
                                disabled={seats === 8}
                                onPress={() => count(seats + 1)}
                              >
                                <Plus size={16} color="#146342" strokeWidth={2.4} />
                              </Tap>
                            </>
                          ) : (
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={{
                                flex: 1,
                                fontFamily: ka ? 'FiraGOSemi' : 'InterBold',
                                fontSize: 12.5,
                                color: green,
                                textAlign: 'center',
                                paddingHorizontal: 6,
                              }}
                            >
                              {label(kind === 'parcel' ? 'parcel' : 'car')}
                            </Text>
                          )}
                        </View>
                      </View>
                    </View>

                    {/* Time slots grid matching .booking-times */}
                    <View>
                      {heading(label('time'))}
                      <View style={[row, { flexWrap: 'wrap', columnGap: '2%', rowGap: 8 }]}>
                        {q.times.map((time) => {
                          const active = time === q.time;
                          return (
                            <Choice
                              key={time}
                              accessibilityLabel={time}
                              active={active}
                              disabled={q.checking}
                              tone="hour"
                              onPress={() => {
                                q.setTime(time);
                                report('');
                              }}
                              style={{
                                width: '23.48%',
                                height: 42,
                                borderRadius: 9,
                                borderColor: active ? green : '#cfdbd0',
                              }}
                            >
                              <Text
                                maxFontSizeMultiplier={1.15}
                                style={{
                                  fontFamily: 'InterBold',
                                  color: active ? '#ffffff' : '#20432d',
                                  fontSize: 15,
                                  fontVariant: ['tabular-nums'],
                                }}
                              >
                                {time}
                              </Text>
                            </Choice>
                          );
                        })}
                      </View>
                      {q.loading && <ActivityIndicator color={green} style={{ marginTop: 10 }} />}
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
                          style={{
                            marginTop: 8,
                            padding: 12,
                            borderRadius: 10,
                            backgroundColor: '#fff1ec',
                            borderWidth: 1,
                            borderColor: '#edc7b9',
                            gap: 6,
                          }}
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
                        <View
                          style={{
                            marginTop: 8,
                            padding: 14,
                            borderRadius: 10,
                            backgroundColor: '#f4f8f0',
                            gap: 10,
                          }}
                        >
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
                          {
                            gap: 7,
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                            borderRadius: 10,
                            backgroundColor: '#f0f6ee',
                            borderWidth: 1,
                            borderColor: '#d7e4d1',
                          },
                        ]}
                      >
                        <History size={16} color={green} />
                        <T style={s.link}>{label('previous')}</T>
                      </Tap>
                    )}

                    {/* Phone field */}
                    <View>
                      {heading(label('phone'))}
                      <PhoneField
                        value={phone}
                        onChange={(v) => {
                          setPhone(v);
                          report('');
                        }}
                        input={phoneInput}
                        next={() => addressInput.current?.focus()}
                      />
                    </View>

                    {/* Address field matching .booking-input-icon */}
                    <View>
                      {heading(label('address'))}
                      <View
                        style={[
                          row,
                          {
                            height: 50,
                            borderRadius: 10,
                            backgroundColor: '#ffffff',
                            borderWidth: focused ? 1.5 : 1,
                            borderColor: focused ? '#167b4b' : '#cbd9ce',
                            paddingHorizontal: 13,
                            gap: 10,
                          },
                        ]}
                      >
                        <MapPin size={19} color="#799381" strokeWidth={2.1} />
                        <TextInput
                          ref={addressInput}
                          accessibilityLabel={label('address')}
                          placeholder={label('addressHint')}
                          onFocus={() => focus(true)}
                          onBlur={() => focus(false)}
                          placeholderTextColor="#8a9a90"
                          selectionColor={green}
                          value={address}
                          onChangeText={(v) => {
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
                            color: '#17392a',
                            fontFamily: 'FiraGO',
                            fontSize: 15.5,
                          }}
                        />
                      </View>
                    </View>

                    {/* Extra services matching .booking-service-options */}
                    <View>
                      {heading(label('extras'))}
                      <Services {...{ luggage, dog, kind, bag, pet, type }} />
                    </View>

                    {/* Cancellation policy note */}
                    <View style={{ borderTopWidth: 1, borderColor: '#e2ebe0', paddingTop: 10 }}>
                      <Tap
                        accessibilityState={{ expanded: policy }}
                        onPress={() => showPolicy(!policy)}
                        style={[row, { justifyContent: 'space-between', minHeight: 36 }]}
                      >
                        <View style={[row, { gap: 7 }]}>
                          <Info size={15} color={green} />
                          <T style={[s.link, { fontSize: 13 }]}>{label('policy')}</T>
                        </View>
                        {policy ? <ChevronUp size={16} color={green} /> : <ChevronDown size={16} color={green} />}
                      </Tap>
                      {policy && (
                        <T style={[s.text, { fontSize: 13, marginTop: 6 }]}>{label('policyText')}</T>
                      )}
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        {showOrder && (
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: '#ffffff',
              borderTopWidth: 1,
              borderTopColor: line,
              boxShadow: '0px -4px 14px rgba(18, 59, 33, 0.05)',
            }}
          >
            {(!!error || storageFailed) && (
              <View
                style={{
                  marginBottom: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 9,
                  backgroundColor: '#fff1ec',
                  borderWidth: 1,
                  borderColor: '#edc7b9',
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
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
