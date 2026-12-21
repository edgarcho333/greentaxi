import { Linking, View } from 'react-native';
import { ChevronRight, PhoneCall } from 'lucide-react-native';
import { Page, T, Tap, s, green, selected } from '../ui';
import { useLanguage } from '../language';
import { office, officeLabel } from '../api';
import { PUBLIC_TOMORROW_MAX_TIME } from '../../../shared/public-booking';

export default function Help() {
  const { label, t } = useLanguage();
  const lines = [
    { name: label('mobile'), tel: office, number: '+995 ' + officeLabel },
    { name: label('landline'), tel: 'tel:+995370228080', number: '+995 370 22 80 80' },
  ];
  return (
    <Page title={label('call')}>
      {lines.map(({ name, tel, number }) => (
        <Tap
          key={tel}
          onPress={() => void Linking.openURL(tel)}
          accessibilityLabel={name + ' ' + number}
          style={[s.card, s.row]}
        >
          <View style={{ backgroundColor: selected, padding: 11, borderRadius: 24 }}>
            <PhoneCall color={green} size={20} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T style={{ fontSize: 13 }}>{name}</T>
            <T weight="bold" style={{ fontSize: 17 }}>
              {number}
            </T>
          </View>
          <ChevronRight color={green} size={18} />
        </Tap>
      ))}
      <T style={s.text}>
        Green Taxi · {label('gori')} — {label('tbilisi')}
      </T>
      <View style={s.card}>
        <T weight="title">{t('როგორ დავჯავშნო?', 'How to book', 'Как оформить заказ')}</T>
        <T style={s.text}>
          {t(
            'აირჩიეთ დღე, დრო და ადგილების რაოდენობა. მიუთითეთ მობილურის ნომერი და აყვანის მისამართი გორში. განაცხადს ოპერატორი განიხილავს.',
            'Choose the date, time and number of passengers. Add your phone number and pickup address in Gori. An operator will review your request.',
            'Выберите день, время и число пассажиров. Укажите телефон и адрес подачи в Гори. Заявку рассмотрит оператор.',
          )}
        </T>
        <T style={s.text}>
          {t(
            'ხვალისთვის შეგიძლიათ დაჯავშნოთ ' +
              PUBLIC_TOMORROW_MAX_TIME +
              '-ის ჩათვლით. დანარჩენი რეისები საქართველოს დროით შუაღამისას გაიხსნება.',
            'Tomorrow’s departures are open through ' +
              PUBLIC_TOMORROW_MAX_TIME +
              '. Later times open at midnight in Georgia.',
            'На завтра можно заказать поездку до ' +
              PUBLIC_TOMORROW_MAX_TIME +
              ' включительно. Остальные рейсы откроются в полночь по времени Грузии.',
          )}
        </T>
      </View>
      <View style={s.card}>
        <T weight="title">{label('policy')}</T>
        <T style={s.text}>{label('policyText')}</T>
      </View>
      <T style={s.text}>
        {t(
          'სხვა ტელეფონზე ჯავშნის გასახსნელად დეტალებიდან დააკოპირეთ პირადი ბმული და გახსენით „ჩემი მგზავრობები“. ბმული საიდუმლოდ შეინახეთ. მისი მფლობელი ჯავშნის ნახვას და გაუქმებას შეძლებს.',
          'To open a trip on another phone, copy the private link from the booking and open My trips. Keep the link private. Anyone with it can view and cancel your booking.',
          'Чтобы открыть заказ на другом телефоне, скопируйте личную ссылку из заказа и откройте «Мои поездки». Не передавайте ссылку другим. По ней можно увидеть и отменить заказ.',
        )}
      </T>
    </Page>
  );
}
