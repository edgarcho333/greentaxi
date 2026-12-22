import { useLanguage } from './language';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { useOrders } from './orders';
import { disablePush, enablePush, pushState, supported } from './push';
import { receipt } from './vault';
import { T, Tap, green, s } from './ui';

export function PushControls() {
  const { lang, t } = useLanguage();
  const { orders, refresh } = useOrders();
  const [state, setState] = useState<Awaited<ReturnType<typeof pushState>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const waiting = orders.filter((item) => item.data?.booking.status === 'waiting');

  useEffect(() => {
    if (!supported || busy) return;
    let current = true;
    const ids = orders.filter((item) => item.data?.booking.status === 'waiting').map((item) => item.id);
    void pushState(ids).then(
      (value) => {
        if (current) setState(value);
      },
      () => {
        if (current) setError('პარამეტრები ვერ ჩაიტვირთა. განაახლეთ სია.');
      },
    );
    return () => {
      current = false;
    };
  }, [orders, busy]);

  async function toggle(enable: boolean) {
    setBusy(true);
    setError('');
    try {
      if (enable) {
        const links = await Promise.all(waiting.map((item) => receipt(item.id)));
        const granted = await enablePush(
          links.filter((link) => link !== null),
          'opt-in',
          () => void refresh(),
          lang,
        );
        if (!granted)
          setError(
            t(
              'შეტყობინებების ნებართვა არ არის მიღებული.',
              'Notification permission is missing.',
              'Нет разрешения на уведомления.',
            ),
          );
      } else {
        await disablePush();
      }
    } catch {
      setError(
        enable
          ? t(
              'ყველა ჯავშანზე შეტყობინება ვერ ჩაირთო. სცადეთ ხელახლა.',
              'Could not enable all notifications. Try again.',
              'Не удалось включить все уведомления. Повторите попытку.',
            )
          : t(
              'გამორთვა ვერ დასრულდა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.',
              'Check your connection and try again.',
              'Проверьте соединение и повторите попытку.',
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!supported)
    return (
      <T style={s.text}>
        {t(
          'ამ ვერსიაში ოპერატორის პასუხს აპის გახსნისას ნახავთ.',
          'Open the app to check the operator’s response.',
          'Откройте приложение, чтобы увидеть ответ оператора.',
        )}
      </T>
    );
  return (
    <View style={s.card}>
      <T weight="action">
        {t('შეტყობინებები ამ მოწყობილობაზე', 'Notifications on this device', 'Уведомления на устройстве')}
      </T>
      {busy || (!state && !error) ? (
        <ActivityIndicator color={green} />
      ) : state?.removing ? (
        <>
          <T style={s.text}>
            {t(
              'სერვერთან დაკავშირებამდე შესაძლოა კვლავ მიიღოთ შეტყობინება.',
              'Notifications may continue until the connection is restored.',
              'Уведомления могут приходить до восстановления связи.',
            )}
          </T>
          <Tap onPress={() => void toggle(false)}>
            <T style={s.link}>{t('გამორთვის ხელახლა ცდა', 'Retry disabling', 'Повторить отключение')}</T>
          </Tap>
        </>
      ) : (
        state && (
          <>
            {(!state.enabled || state.unregistered) && (
              <>
                <T style={s.text}>
                  {t(
                    'მიიღეთ ოპერატორის პასუხი ახალ განაცხადებზე.',
                    'Get updates on new bookings.',
                    'Получайте ответы о новых заказах.',
                  )}
                  {waiting.length > 0 &&
                    t(
                      ' ასევე ჩაირთვება მოლოდინში მყოფ ჯავშნებზე, მათ შორის ბმულით დამატებულებზე (',
                      ' Also includes pending bookings, including those added by link (',
                      ' Также для заявок в ожидании, в том числе добавленных по ссылке (',
                    ) +
                      waiting.map((item) => '#' + item.id).join(', ') +
                      ').'}
                </T>
                <Tap onPress={() => void toggle(true)}>
                  <T style={s.link}>
                    {state.enabled
                      ? t(
                          'ყველა ნაჩვენებ ჯავშანზე ჩართვა',
                          'Enable for all visible bookings',
                          'Включить для всех показанных заказов',
                        )
                      : t('შეტყობინებების ჩართვა', 'Enable notifications', 'Включить уведомления')}
                  </T>
                </Tap>
              </>
            )}
            {state.enabled && (
              <Tap onPress={() => void toggle(false)}>
                <T style={s.link}>
                  {t('შეტყობინებების გამორთვა', 'Turn off notifications', 'Отключить уведомления')}
                </T>
              </Tap>
            )}
          </>
        )
      )}
      {state?.denied && !state.removing && (
        <Tap onPress={() => void Linking.openSettings()}>
          <T style={s.link}>
            {t(
              'დაუშვით შეტყობინებები ტელეფონის პარამეტრებში',
              'Allow notifications in settings',
              'Разрешить уведомления в настройках',
            )}
          </T>
        </Tap>
      )}
      {!!error && (
        <T accessibilityRole="alert" style={s.error}>
          {error}
        </T>
      )}
    </View>
  );
}
