import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { readLanguage, writeLanguage } from './vault';

export const languages = ['ka', 'en', 'ru'] as const;
export type Language = (typeof languages)[number];
type Words = readonly [string, string, string];
const Context = createContext<{ lang: Language; change: (lang: Language) => void }>({
  lang: 'ka',
  change: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Language>('ka');
  const chosen = useRef(false);
  useEffect(() => {
    void readLanguage()
      .then((code) => {
        if (!chosen.current && languages.some((l) => l === code)) set(code as Language);
      })
      .catch(() => {});
  }, []);
  function change(code: Language) {
    chosen.current = true;
    set(code);
    void writeLanguage(code).catch(() => {});
  }
  return <Context.Provider value={{ lang, change }}>{children}</Context.Provider>;
}

export function useLanguage() {
  const { lang, change } = useContext(Context);
  const index = languages.indexOf(lang);
  const t = (...options: Words) => options[index];
  const label = (key: keyof typeof labels) => labels[key][index];
  return { lang, change, t, label, index };
}

export const countries = [
  [
    'საქართველო',
    'სომხეთი',
    'აზერბაიჯანი',
    'თურქეთი',
    'რუსეთი',
    'ყაზახეთი',
    'უკრაინა',
    'აშშ და კანადა',
    'სხვა ქვეყანა',
  ],
  [
    'Georgia',
    'Armenia',
    'Azerbaijan',
    'Türkiye',
    'Russia',
    'Kazakhstan',
    'Ukraine',
    'USA and Canada',
    'Other country',
  ],
  [
    'Грузия',
    'Армения',
    'Азербайджан',
    'Турция',
    'Россия',
    'Казахстан',
    'Украина',
    'США и Канада',
    'Другая страна',
  ],
];
const labels = {
  trips: ['ჩემი მგზავრობები', 'My trips', 'Мои поездки'],
  route: ['მიმართულება', 'Route', 'Маршрут'],
  gori: ['გორი', 'Gori', 'Гори'],
  tbilisi: ['თბილისი', 'Tbilisi', 'Тбилиси'],
  fromGori: ['გორიდან თბილისში', 'Gori to Tbilisi', 'Из Гори в Тбилиси'],
  fromTbilisi: ['თბილისიდან გორში', 'Tbilisi to Gori', 'Из Тбилиси в Гори'],
  date: ['თარიღი', 'Date', 'Дата'],
  today: ['დღეს', 'Today', 'Сегодня'],
  tomorrow: ['ხვალ', 'Tomorrow', 'Завтра'],
  passengers: ['მგზავრები', 'Passengers', 'Пассажиры'],
  less: ['მგზავრის გამოკლება', 'Remove a passenger', 'Уменьшить число пассажиров'],
  more: ['მგზავრის დამატება', 'Add a passenger', 'Добавить пассажира'],
  time: ['გასვლის დრო', 'Departure time', 'Время отправления'],
  noToday: [
    'დღეს შესაფერისი რეისი აღარ არის. ნაჩვენებია ხვალინდელი განრიგი.',
    'No more departures are available today. Showing tomorrow’s times.',
    'На сегодня подходящих рейсов больше нет. Показано время на завтра.',
  ],
  phone: ['ტელეფონი', 'Phone number', 'Телефон'],
  country: ['ქვეყნის კოდი', 'Country code', 'Код страны'],
  international: ['კოდი და ნომერი', 'Code and number', 'Код и номер'],
  address: ['აყვანის მისამართი გორში', 'Pickup address in Gori', 'Адрес подачи в Гори'],
  addressHint: ['ქუჩა და სახლის ნომერი', 'Street and house number', 'Улица и номер дома'],
  extras: ['დამატებითი სერვისები', 'Extras', 'Дополнительные услуги'],
  bag: ['ბარგი', 'Luggage', 'Багаж'],
  pet: ['ცხოველი', 'Pet', 'Животное'],
  parcel: ['ამანათი', 'Parcel', 'Посылка'],
  car: ['მთელი მანქანა', 'Entire car', 'Машина целиком'],
  book: ['დაჯავშნა', 'Book a ride', 'Забронировать'],
  home: ['დაჯავშნა', 'Book', 'Бронь'],
  contacts: ['კონტაქტი', 'Contacts', 'Контакты'],
  close: ['დახურვა', 'Close', 'Закрыть'],
  call: ['ოპერატორთან დარეკვა', 'Call the operator', 'Позвонить оператору'],
  mobile: ['მობილური', 'Mobile', 'Мобильный'],
  landline: ['ქალაქის ნომერი (გორი)', 'Gori landline', 'Городской, Гори'],
  toBook: [
    'დასაჯავშნად დაურეკეთ ოპერატორს.',
    'To book a ride, call the operator.',
    'Для бронирования позвоните оператору.',
  ],
  needPhone: ['მიუთითეთ ტელეფონის ნომერი.', 'Enter your phone number.', 'Укажите номер телефона.'],
  gePhone: [
    'შეიყვანეთ მობილურის 9-ნიშნა ნომერი, რომელიც 5-ით იწყება.',
    'Enter a 9-digit Georgian mobile number starting with 5.',
    'Введите 9 цифр грузинского мобильного номера, начиная с 5.',
  ],
  badPhone: [
    'შეამოწმეთ ქვეყნის კოდი და ტელეფონის ნომერი.',
    'Check the country code and phone number.',
    'Проверьте код страны и номер телефона.',
  ],
  badAddress: [
    'მიუთითეთ ქუჩა და სახლის ნომერი გორში.',
    'Enter the street and house number in Gori.',
    'Укажите улицу и номер дома в Гори.',
  ],
  alerts: ['შეტყობინებები', 'Notifications', 'Уведомления'],
  refresh: ['განახლება', 'Refresh', 'Обновить'],
  schedule: ['განრიგის განახლება', 'Refresh schedule', 'Обновить расписание'],
  retry: ['ხელახლა ცდა', 'Try again', 'Повторить'],
  previous: ['წინა ჯავშნიდან შევსება', 'Fill from last trip', 'Заполнить из прошлой поездки'],
  details: ['ჯავშნის დეტალები', 'Booking details', 'Детали заказа'],
  booking: ['ჯავშანი', 'Booking', 'Заказ'],
  policy: ['გაუქმების პირობები', 'Cancellation policy', 'Условия отмены'],
  policyText: [
    'დადასტურებამდე გაუქმება ნებისმიერ დროს უფასოა. დადასტურების შემდეგ უფასოდ გააუქმებთ რეისამდე მინიმუმ 60 წუთით ადრე. მოგვიანებით საფასური გადასახდელია. დაუკავშირდით ოფისს.',
    'You can cancel free of charge before confirmation. Once confirmed, cancel at least 60 minutes before departure to avoid paying the fare. For later cancellations, call the office.',
    'До подтверждения отмена бесплатна. После подтверждения отмените заказ минимум за 60 минут до отправления. Позже потребуется оплатить поездку. Позвоните в офис.',
  ],
} satisfies Record<string, Words>;
