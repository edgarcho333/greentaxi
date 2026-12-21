import { useLanguage } from './language';
import { useState, useRef } from 'react';
import { TextInput, View } from 'react-native';
import { ChevronUp } from 'lucide-react-native';
import { ChevronDownIcon, CopyIcon, LinkIcon, ShieldIcon } from './Icons';
import { setStringAsync } from 'expo-clipboard';
import { ApiError, privateReceipt, readOrder, site } from './api';
import { useOrders } from './orders';
import { remember, receipt } from './vault';
import { T, Tap, Button, s, ink, green } from './ui';
import { useToast } from './Toast';

export function ImportLink() {
  const { t } = useLanguage();
  const { open } = useOrders();
  const [expanded, toggle] = useState(false);
  const [value, edit] = useState('');
  const [error, report] = useState('');
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  async function check() {
    if (lock.current) return;
    const r = privateReceipt(value);
    const invalid = t(
      'ბმული არასწორია ან ჯავშანი აღარ არის ხელმისაწვდომი.',
      'The link is invalid or the booking is unavailable.',
      'Ссылка неверна или заказ недоступен.',
    );
    if (!r) return report(invalid);
    wait(true);
    lock.current = true;
    report('');
    try {
      await readOrder(r);
      await remember(r);
      edit('');
      toggle(false);
      open(r.id);
    } catch (e) {
      report(
        e instanceof ApiError && e.status === 404
          ? invalid
          : t(
              'ბმულის შემოწმება ვერ მოხერხდა. სცადეთ ხელახლა.',
              'Could not check the link. Try again.',
              'Не удалось проверить ссылку. Повторите попытку.',
            ),
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <View style={s.card}>
      <Tap
        style={s.split}
        accessibilityState={{ expanded }}
        disabled={busy}
        onPress={() => {
          edit('');
          report('');
          toggle(!expanded);
        }}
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
          <LinkIcon color="#ffffff" size={17} />
        </View>
        <T weight="semi" style={{ flex: 1, marginLeft: 4, fontSize: 15, color: ink }}>
          {t('პირადი ბმულით გახსნა', 'Open a private link', 'Открыть по личной ссылке')}
        </T>
        {expanded ? <ChevronUp size={18} color={ink} strokeWidth={2.2} /> : <ChevronDownIcon size={18} color={ink} />}
      </Tap>
      {expanded && (
        <>
          <T style={s.text}>
            {t(
              'ჩასვით საიტზე ან სხვა ტელეფონზე მიღებული პირადი ბმული.',
              'Paste the private link from the website or another phone.',
              'Вставьте личную ссылку с сайта или другого телефона.',
            )}
          </T>
          <TextInput
            accessibilityLabel={t('ჯავშნის პირადი ბმული', 'Private booking link', 'Личная ссылка на заказ')}
            placeholder="https://green-taxi.ge/booking/..."
            placeholderTextColor="#7b8d80"
            secureTextEntry
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            importantForAutofill="no"
            value={value}
            onChangeText={(v) => {
              edit(v);
              report('');
            }}
            editable={!busy}
            style={{
              borderRadius: 13,
              backgroundColor: '#f7faf7',
              borderWidth: 1.2,
              borderColor: '#cfdcd0',
              color: ink,
              fontFamily: 'FiraGO',
              fontSize: 15.5,
              paddingHorizontal: 14,
              paddingVertical: 12,
              minHeight: 48,
            }}
          />
          {!!error && (
            <T accessibilityRole="alert" style={s.error}>
              {error}
            </T>
          )}
          <Button
            title={
              busy
                ? t('მოწმდება…', 'Checking…', 'Проверка…')
                : t('ჯავშნის გახსნა', 'Open booking', 'Открыть заказ')
            }
            press={check}
            disabled={!value.trim() || busy}
          />
        </>
      )}
    </View>
  );
}

export function CopyLink({ id }: { id: number }) {
  const { t } = useLanguage();
  const showToast = useToast();
  const [message, tell] = useState('');
  async function copy() {
    try {
      const r = await receipt(id);
      if (!r || r.id !== id) throw new Error();
      const url = site + '/booking/' + id + '#' + r.token;
      if (!(await setStringAsync(url))) throw new Error();
      const ok = t('ბმული დაკოპირებულია.', 'Link copied.', 'Ссылка скопирована.');
      tell(ok);
      showToast(ok);
    } catch {
      const fail = t('ბმულის კოპირება ვერ მოხერხდა.', 'Could not copy the link.', 'Не удалось скопировать ссылку.');
      tell(fail);
      showToast(fail, 'error');
    }
  }
  return (
    <View style={s.card}>
      <View style={s.row}>
        <ShieldIcon size={20} color={green} />
        <T weight="title">{t('პირადი ბმული', 'Private link', 'Личная ссылка')}</T>
      </View>
      <T style={s.text}>
        {t(
          'შეინახეთ მხოლოდ თქვენთვის. ვისაც ეს ბმული აქვს, შეუძლია ჯავშნის ნახვა და გაუქმება.',
          'Keep this link private. Anyone with it can view or cancel your booking.',
          'Не передавайте ссылку другим. По ней можно посмотреть или отменить заказ.',
        )}
      </T>
      <Tap
        style={[
          s.row,
          {
            minHeight: 46,
            justifyContent: 'center',
            borderRadius: 13,
            borderWidth: 1,
            borderColor: '#d0ddd0',
            backgroundColor: '#ffffff',
          },
        ]}
        onPress={copy}
      >
        <CopyIcon size={17} color={green} />
        <T weight="semi" style={{ color: ink, fontSize: 14.5 }}>
          {t('ბმულის კოპირება', 'Copy link', 'Скопировать ссылку')}
        </T>
      </Tap>
      {!!message && (
        <T accessibilityRole="alert" style={s.text}>
          {message}
        </T>
      )}
    </View>
  );
}
