import { View } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { ChevronRightIcon, DocIcon, PhoneIcon, ShieldIcon, SupportIcon } from '../Icons';
import { Page, T, Tap, s, green, gray, ink, line, useOpenLink } from '../ui';
import { useLanguage } from '../language';
import { office, officeLabel } from '../api';
import { PUBLIC_TOMORROW_MAX_TIME } from '../../../shared/public-booking';

export default function Help() {
  const openLink = useOpenLink();
  const { lang, label, t } = useLanguage();
  const lines = [
    { name: label('mobile'), tel: office, number: '+995 ' + officeLabel },
    { name: label('landline'), tel: 'tel:+995370228080', number: '+995 370 22 80 80' },
  ];
  const legalLinks = [
    {
      title: t('კონფიდენციალურობის პოლიტიკა', 'Privacy Policy', 'Политика конфиденциальности'),
      url: `https://green-taxi.ge/privacy?lang=${lang}`,
      Icon: ShieldIcon,
    },
    {
      title: t('მომსახურების წესები', 'Terms of Service', 'Условия использования'),
      url: `https://green-taxi.ge/terms?lang=${lang}`,
      Icon: DocIcon,
    },
    {
      title: t('მხარდაჭერა და მონაცემთა წაშლა', 'Support & Data Deletion', 'Поддержка и удаление данных'),
      url: `https://green-taxi.ge/support?lang=${lang}`,
      Icon: SupportIcon,
    },
  ];
  return (
    <Page title={label('call')}>
      {lines.map(({ name, tel, number }) => (
        <Tap
          key={tel}
          onPress={() => openLink(tel, number)}
          accessibilityLabel={name + ' ' + number}
          style={[s.card, s.row]}
        >
          <View
            style={{
              backgroundColor: green,
              width: 42,
              height: 42,
              borderRadius: 21,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <PhoneIcon color="#ffffff" size={19} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <T style={{ fontSize: 13, color: gray }}>{name}</T>
            <T weight="bold" style={{ fontSize: 17, color: ink }}>
              {number}
            </T>
          </View>
          <ChevronRightIcon color={gray} size={18} />
        </Tap>
      ))}
      <T style={s.text}>
        Green Taxi · {label('gori')} - {label('tbilisi')}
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
      <View style={[s.card, { paddingVertical: 6, gap: 0 }]}>
        {legalLinks.map(({ title, url, Icon }, index) => (
          <Tap
            key={url}
            accessibilityRole="link"
            accessibilityLabel={title}
            onPress={() => openLink(url)}
            style={[
              s.row,
              {
                minHeight: 48,
                paddingVertical: 10,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: line,
              },
            ]}
          >
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                backgroundColor: '#eff3ef',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon color={ink} size={17} />
            </View>
            <T weight="semi" style={{ flex: 1, fontSize: 14.5, color: ink }}>
              {title}
            </T>
            <ExternalLink color={gray} size={15} strokeWidth={2} />
          </Tap>
        ))}
      </View>
      <T style={{ fontSize: 12.5, lineHeight: 19, color: gray, textAlign: 'center', paddingBottom: 8 }}>
        {t(
          'ი/მ სოფიო გუგუტიშვილი · ს/კ 59001039860',
          'IE Sopio Gugutishvili · ID 59001039860',
          'ИП Софио Гугутишвили · ID 59001039860',
        )}
      </T>
    </Page>
  );
}
