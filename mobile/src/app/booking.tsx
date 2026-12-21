import { artwork } from '../artwork';
import { useLanguage } from '../language';
import { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, View, Image } from 'react-native';
import { router, useLocalSearchParams, useIsFocused } from 'expo-router';
import { Page, PhoneButton, T, Tap, s, green, gray, mint } from '../ui';
import { ApiError, readOrder, explain, stops } from '../api';
import { formatPhone } from '../../../shared/phone';
import { ArrowLeft, MapPin, CircleDot, RefreshCw, Phone, Users, Clock3 } from 'lucide-react-native';
import { CopyLink } from '../PrivateLinks';
import { receipt } from '../vault';
import { hasDeparted, useOrders } from '../orders';
import { route, Badge, summary } from '../history';
import { dayLabel, deadlineLabel } from '../schedule';
import { useToast } from '../Toast';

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
  useEffect(() => {
    if (!active) return;
    track(id);
    void refresh(id);
    const timer = setInterval(() => tick(performance.now()), 1000);
    return () => {
      track();
      clearInterval(timer);
    };
  }, [id, active, refresh, track]);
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
      showToast(t('ჯავშანი გაუქმებულია.', 'Booking cancelled.', 'Заказ отменён.'));
    } catch (e) {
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
    <Page title={label('details')}>
      <View style={s.split}>
        <Tap style={[s.row, { minHeight: 44 }]} onPress={() => router.replace('/bookings')}>
          <ArrowLeft size={18} color={green} />
          <T style={s.link}>{label('trips')}</T>
        </Tap>
        <Tap
          style={[s.row, { minHeight: 44 }]}
          disabled={busy || saving}
          onPress={() => void refresh(id)}
          accessibilityLabel={t('ჯავშნის განახლება', 'Refresh booking', 'Обновить заказ')}
        >
          <RefreshCw size={17} color={green} />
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
            <View style={{ backgroundColor: green }}>
              <Image
                source={Number(b.time.slice(0, 2)) >= 19 ? artwork.night : artwork.day}
                style={{ width: '100%', aspectRatio: 432 / 180 }}
                resizeMode="cover"
              />
              <Image
                source={artwork.car}
                style={{
                  position: 'absolute',
                  bottom: '5%',
                  left: '29%',
                  width: '42%',
                  height: '56%',
                  transform: [{ scaleX: b.direction === 'gori-tbilisi' ? 1 : -1 }],
                }}
                resizeMode="contain"
              />
            </View>
            <View style={{ backgroundColor: green, padding: 18, gap: 10 }}>
              <View style={s.split}>
                <T weight="title" style={{ color: 'white', fontSize: 18 }}>
                  {route(b, language)}
                </T>
                <T style={{ color: '#c7e4d9' }}>№{id}</T>
              </View>
              <View style={s.split}>
                <T weight="title" style={{ fontSize: 26, color: mint }}>
                  {b.time}
                </T>
                <T weight="semi" style={{ color: 'white' }}>
                  {dayLabel(b.date, lang)} {b.date.slice(0, 4)}
                </T>
              </View>
            </View>
            <View style={{ padding: 16, gap: 14 }}>
              <Badge b={b} />
              {stops(b).map((name, i) => (
                <View style={s.row} key={i}>
                  {i ? <MapPin size={20} color={green} /> : <CircleDot size={20} color={green} />}
                  <View style={{ flex: 1, gap: 3 }}>
                    <T style={{ fontSize: 13, color: gray }}>
                      {i
                        ? t('ჩამოსვლა', 'Arrival', 'Прибытие')
                        : b.direction === 'gori-tbilisi'
                          ? t('აყვანის მისამართი', 'Pickup address', 'Адрес подачи')
                          : t('ჩასხდომის ადგილი', 'Pickup stop', 'Место посадки')}
                    </T>
                    <T weight="semi">{name}</T>
                  </View>
                </View>
              ))}
              <View style={{ borderTopWidth: 1, borderColor: '#dce9e3', paddingTop: 12, gap: 10 }}>
                <View style={s.row}>
                  <Users size={19} color={green} />
                  <T style={{ flex: 1 }}>{summary(b, language)}</T>
                </View>
                <View style={s.row}>
                  <Phone size={18} color={green} />
                  <T>{formatPhone(b.phone)}</T>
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
                <Clock3 size={19} color={green} />
                <T weight="action">
                  {t('უფასო გაუქმების ბოლო ვადა', 'Free cancellation until', 'Бесплатная отмена до')}
                </T>
              </View>
              <T style={s.title}>{deadlineLabel(deadline)}</T>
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
              <View style={s.card}>
                <T weight="title">
                  {t('ნამდვილად გსურთ ჯავშნის გაუქმება?', 'Cancel this booking?', 'Отменить этот заказ?')}
                </T>
                <T style={s.text}>
                  {route(b, language)} · {dayLabel(b.date, lang)} · {b.time}
                </T>
                <Tap disabled={saving} onPress={cancel} style={{ paddingVertical: 12 }}>
                  <T weight="title" style={s.error}>
                    {t('დიახ, გავაუქმო', 'Yes, cancel', 'Да, отменить')}
                  </T>
                </Tap>
                <Tap
                  disabled={saving}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={() => ask(undefined)}
                >
                  <T style={s.link}>{t('ჯავშნის დატოვება', 'Keep booking', 'Оставить заказ')}</T>
                </Tap>
              </View>
            ) : (
              <Tap onPress={() => ask(target)} style={s.card}>
                <T weight="action" style={s.error}>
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
