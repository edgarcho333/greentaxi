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
import { ArrowRight, MapPin, Plus, Minus, History, ChevronDown, ChevronUp } from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { normalizePhone } from '../../../shared/phone';
import { ApiError, createOrder, livePreview, type Service, type Attempt } from '../api';
import { save, pending, stage } from '../vault';
import { dayLabel, useSchedule } from '../schedule';
import { Button, PhoneButton, T, Tap, s, green } from '../ui';
import { useOrders } from '../orders';
import { enablePush } from '../push';
import { useLanguage } from '../language';
import { BookButton, Choice, Cover, Gradient, Tick, center, lift, paper, row, useSize } from '../Journey';
import { PhoneField, parsePhone, phoneValue } from '../PhoneField';
import { Services } from '../ServiceArt';

export default function Home() {
  const q = useSchedule();
  const { lang, label, t } = useLanguage();
  const { small, u, w } = useSize();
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

  const font: TextStyle = {
    fontFamily: ka ? 'BPG' : 'InterBold',
    color: '#191c18',
    letterSpacing: ka ? 0 : -0.15,
    includeFontPadding: false,
  };
  const section = Math.max(11, 12 * u);
  const fieldHeight = Math.max(44, 46 * u);
  function heading(text: string, large = false) {
    return (
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.25}
        style={[
          font,
          {
            fontSize: ka ? Math.max(12.5, (large ? 14.5 : 14) * u) : Math.max(13.5, (large ? 16 : 15.5) * u),
            lineHeight: Math.max(17, 19 * u),
            marginLeft: 3 * u,
            marginBottom: Math.max(6, 7 * u),
          },
        ]}
      >
        {text}
      </Text>
    );
  }
  const noTrips = !q.error && !q.checking && !q.times.length;
  const routeHeight = Math.max(40, 43 * u);
  const showOrder = !reverse && (!retry || busy);
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: '#e7efe1' }}>
      <KeyboardAvoidingView
        style={{ flex: 1, width: w, alignSelf: 'center', backgroundColor: paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator
          contentContainerStyle={{ flexGrow: 1, backgroundColor: '#91d6fd' }}
        >
          <Cover />
          <View
            style={{
              flexGrow: 1,
              backgroundColor: paper,
              borderTopLeftRadius: 33 * u,
              borderTopRightRadius: 33 * u,
              paddingTop: Math.max(12, 14 * u),
              paddingHorizontal: (small ? 17 : 21) * u,
              paddingBottom: 6,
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
                {heading(label('route'), true)}
                <View style={[row, { gap: 6 * u, marginHorizontal: u }]}>
                  {[false, true].map((back) => {
                    const active = reverse === back;
                    const color = active ? 'white' : '#0b0b0b';
                    const style: TextStyle = {
                      ...font,
                      color,
                      fontSize: Math.max(ka ? 11 : 13, (ka ? 13.1 : 15) * u),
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
                          flex: active ? 1.035 : 1,
                          height: routeHeight,
                          gap: 4 * u,
                          paddingRight: active ? 24 * u : 0,
                        }}
                      >
                        <Text style={style} maxFontSizeMultiplier={1.05} numberOfLines={1} adjustsFontSizeToFit>
                          {label(back ? 'tbilisi' : 'gori')}
                        </Text>
                        <View>
                          <ArrowRight size={16 * u} strokeWidth={2.35} color={color} />
                        </View>
                        <Text style={style} maxFontSizeMultiplier={1.05} numberOfLines={1} adjustsFontSizeToFit>
                          {label(back ? 'gori' : 'tbilisi')}
                        </Text>
                        {active && (
                          <View style={{ position: 'absolute', right: 7 * u }}>
                            <Tick u={u} white size={21} />
                          </View>
                        )}
                      </Choice>
                    );
                  })}
                </View>
                {reverse ? (
                  <View style={[s.card, { marginTop: 16, backgroundColor: '#fffdfa' }]}>
                    <T weight="title">
                      {label('tbilisi')} → {label('gori')}
                    </T>
                    <T>{label('toBook')}</T>
                    <PhoneButton />
                  </View>
                ) : (
                  <>
                    <View
                      style={[
                        row,
                        { alignItems: 'flex-start', marginHorizontal: u, marginTop: section, gap: 11 * u },
                      ]}
                    >
                      <View style={{ width: '56.9%' }}>
                        {heading(label('date'))}
                        <View style={[row, { gap: 6 * u }]}>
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
                                  flex: active ? (ka ? 0.91 : 1.1) : 1,
                                  height: routeHeight,
                                  paddingRight: active ? 23 * u : 0,
                                }}
                              >
                                <Text
                                  maxFontSizeMultiplier={1.07}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  style={[
                                    font,
                                    { fontSize: Math.max(11.5, (ka ? 13.4 : lang === 'ru' ? 13.2 : 14) * u) },
                                  ]}
                                >
                                  {label(day)}
                                </Text>
                                {active && (
                                  <View style={{ position: 'absolute', right: 7 * u }}>
                                    <Tick u={u} />
                                  </View>
                                )}
                              </Choice>
                            );
                          })}
                        </View>
                      </View>
                      <View
                        style={{ flex: 1, paddingLeft: 14 * u, borderLeftWidth: 1, borderColor: '#d5ceca' }}
                      >
                        {heading(label('passengers'))}
                        <View
                          style={[
                            row,
                            lift,
                            {
                              justifyContent: 'space-between',
                              height: routeHeight,
                              paddingHorizontal: 9 * u,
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
                                    backgroundColor: '#f6f3f2',
                                    width: Math.max(27, 30 * u),
                                    height: Math.max(27, 30 * u),
                                    borderWidth: 0.7,
                                    borderColor: '#26190015',
                                  },
                                ]}
                                hitSlop={6}
                                accessibilityLabel={label('less')}
                                disabled={seats === 1}
                                onPress={() => count(seats - 1)}
                              >
                                <Minus size={16 * u} color="#111" />
                              </Tap>
                              <Text
                                accessibilityLiveRegion="polite"
                                maxFontSizeMultiplier={1.2}
                                style={{
                                  fontFamily: 'InterBold',
                                  color: '#111',
                                  fontSize: Math.max(17, 20 * u),
                                }}
                              >
                                {seats}
                              </Text>
                              <Tap
                                style={[center, { width: Math.max(27, 30 * u), height: Math.max(27, 30 * u) }]}
                                hitSlop={6}
                                accessibilityLabel={label('more')}
                                disabled={seats === 8}
                                onPress={() => count(seats + 1)}
                              >
                                <Gradient tone="pale" />
                                <View>
                                  <Plus size={17 * u} color="#08700a" />
                                </View>
                              </Tap>
                            </>
                          ) : (
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[font, { flex: 1, fontSize: Math.max(10, 11.4 * u), textAlign: 'center' }]}
                            >
                              {label(kind === 'parcel' ? 'parcel' : 'car')}
                            </Text>
                          )}
                        </View>
                      </View>
                    </View>
                    <View style={{ marginTop: section }}>
                      {heading(label('time'))}
                      <View
                        style={[row, { flexWrap: 'wrap', columnGap: '2%', rowGap: 8, paddingHorizontal: u }]}
                      >
                        {q.times.map((time) => (
                          <Choice
                            key={time}
                            accessibilityLabel={time}
                            active={time === q.time}
                            disabled={q.checking}
                            tone="hour"
                            onPress={() => {
                              q.setTime(time);
                              report('');
                            }}
                            style={{ width: '23.48%', height: Math.max(36, 38 * u) }}
                          >
                            <Text
                              maxFontSizeMultiplier={1.2}
                              style={{
                                fontFamily: 'InterBold',
                                color: time === q.time ? 'white' : '#111',
                                fontSize: Math.max(13.5, 15 * u),
                                letterSpacing: -0.2,
                              }}
                            >
                              {time}
                            </Text>
                          </Choice>
                        ))}
                      </View>
                      {q.loading && <ActivityIndicator color={green} />}
                      {!!q.notice && (
                        <T accessibilityRole="alert" style={s.text}>
                          {t(
                            q.notice,
                            'The schedule changed. Choose a time again.',
                            'Расписание изменилось. Выберите время заново.',
                          )}
                        </T>
                      )}
                      {!!q.error && (
                        <Tap accessibilityLabel={label('schedule')} onPress={q.refresh} style={s.card}>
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
                        <>
                          <T style={s.text}>
                            {t(
                              'ამ დღისთვის თავისუფალი რეისი აღარ არის.',
                              'No more departures on this date.',
                              'На этот день рейсов больше нет.',
                            )}
                          </T>
                          <PhoneButton />
                        </>
                      )}
                    </View>
                    {previous && (!phone.digits || !address.trim()) && (
                      <Tap
                        accessibilityLabel={label('previous')}
                        onPress={reuse}
                        style={[row, { gap: 6, minHeight: 39, marginTop: 6 }]}
                      >
                        <History size={17} color={green} />
                        <T style={s.link}>{label('previous')}</T>
                      </Tap>
                    )}
                    <View style={{ marginTop: section }}>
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
                    <View style={{ marginTop: section }}>
                      {heading(label('address'))}
                      <View
                        style={[
                          row,
                          lift,
                          {
                            height: fieldHeight,
                            borderRadius: 16 * u,
                            borderColor: focused ? green : '#fff9',
                            paddingHorizontal: (small ? 12 : 19) * u,
                            gap: 15 * u,
                          },
                        ]}
                      >
                        <MapPin size={22 * u} fill="#747373" color="#747373" />
                        <View
                          pointerEvents="none"
                          style={{
                            position: 'absolute',
                            left: (small ? 20 : 27) * u,
                            top: '36%',
                            width: 6 * u,
                            height: 6 * u,
                            borderRadius: 6,
                            backgroundColor: 'white',
                          }}
                        />
                        <TextInput
                          ref={addressInput}
                          accessibilityLabel={label('address')}
                          placeholder={label('addressHint')}
                          onFocus={() => focus(true)}
                          onBlur={() => focus(false)}
                          placeholderTextColor="#716e6e"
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
                            color: '#171717',
                            fontFamily: ka && !address ? 'BPG' : 'FiraGO',
                            fontSize: ka && !address ? Math.max(12, 14 * u) : 16,
                          }}
                        />
                      </View>
                    </View>
                    <View style={{ marginTop: section }}>
                      {heading(label('extras'), true)}
                      <Services {...{ luggage, dog, kind, bag, pet, type }} />
                    </View>

                    <Tap
                      accessibilityState={{ expanded: policy }}
                      onPress={() => showPolicy(!policy)}
                      style={[row, center, { gap: 5, minHeight: 40, marginTop: 4 }]}
                    >
                      <T style={[s.link, { fontSize: 13 }]}>{label('policy')}</T>
                      {policy ? <ChevronUp size={14} color={green} /> : <ChevronDown size={14} color={green} />}
                    </Tap>
                    {policy && <T style={[s.text, { fontSize: 13 }]}>{label('policyText')}</T>}
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>
        {showOrder && (
          <View
            style={{
              paddingHorizontal: Math.max(12, 16 * u),
              paddingVertical: 8,
              backgroundColor: paper,
              boxShadow: '0px -5px 10px rgba(52, 32, 16, 0.06)',
            }}
          >
            {(!!error || storageFailed) && (
              <T accessibilityRole="alert" style={[s.error, { marginBottom: 6, textAlign: 'center' }]}>
                {storageFailed ? storageError : error}
              </T>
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
