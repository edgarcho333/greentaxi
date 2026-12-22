export type LegalPageKind = 'privacy' | 'terms' | 'support';
export type LegalLang = 'en' | 'ka' | 'ru';

export const LEGAL_LANGUAGES: readonly LegalLang[] = ['en', 'ka', 'ru'] as const;

export const LEGAL_ENTITY = {
  brandKa: 'მწვანე ტაქსი',
  brandEn: 'Green Taxi',
  brandRu: 'Зелёное такси (Green Taxi)',
  legalNameKa: 'სოფიო გუგუტიშვილი',
  legalNameEn: 'Sopio Gugutishvili',
  legalNameRu: 'Софио Гугутишвили',
  legalFormKa: 'ინდივიდუალური მეწარმე (ი/მ)',
  legalFormEn: 'Individual Entrepreneur (IE)',
  legalFormRu: 'Индивидуальный предприниматель (ИП)',
  idNumber: '59001039860',
  registrationDate: '08/08/2016',
  extractNumber: 'B16111376',
  registeringAuthorityKa: 'სსიპ საჯარო რეესტრის ეროვნული სააგენტო (საქართველოს იუსტიციის სამინისტრო)',
  registeringAuthorityEn: 'LEPL National Agency of Public Registry (Ministry of Justice of Georgia)',
  registeringAuthorityRu: 'ЮЛПП Национальное агентство публичного реестра (Министерство юстиции Грузии)',
  addressKa: 'საქართველო, გორის რაიონი, ს. გუგუტიაანთ კარი',
  addressEn: 'Village Gugutiaantkari, Gori Municipality, Georgia',
  addressRu: 'Грузия, Горийский район, с. Гугутианткари',
  mobileHref: 'tel:+995597038080',
  mobileDisplay: '+995 597 03 80 80',
  landlineHref: 'tel:+995370228080',
  landlineDisplay: '+995 370 22 80 80',
  website: 'https://green-taxi.ge',
  effectiveDateIso: '2026-12-22',
} as const;

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface DataTableRow {
  category: string;
  details: string;
  purpose: string;
  retention: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface LegalUiCopy {
  langLabel: string;
  navHome: string;
  navPrivacy: string;
  navTerms: string;
  navSupport: string;
  backToBooking: string;
  lastUpdatedLabel: string;
  effectiveDate: string;
  entityCardTitle: string;
  entityFields: {
    brand: string;
    legalName: string;
    legalForm: string;
    idNumber: string;
    registrationDate: string;
    authority: string;
    address: string;
    phones: string;
    website: string;
  };
  entityValues: {
    brand: string;
    legalName: string;
    legalForm: string;
    authority: string;
    address: string;
  };
  footerCopy: string;
  privacy: {
    title: string;
    metaDescription: string;
    eyebrow: string;
    subtitle: string;
    highlights: string[];
    tableTitle: string;
    tableHeaders: [string, string, string, string];
    tableRows: DataTableRow[];
    sections: LegalSection[];
  };
  terms: {
    title: string;
    metaDescription: string;
    eyebrow: string;
    subtitle: string;
    highlights: string[];
    sections: LegalSection[];
  };
  support: {
    title: string;
    metaDescription: string;
    eyebrow: string;
    subtitle: string;
    callTitle: string;
    callSubtitle: string;
    mobileLabel: string;
    mobileNote: string;
    landlineLabel: string;
    landlineNote: string;
    serviceTitle: string;
    serviceBullets: string[];
    cancellationTitle: string;
    cancellationParagraphs: string[];
    deletionTitle: string;
    deletionParagraphs: string[];
    faqTitle: string;
    faqs: FaqItem[];
    linksTitle: string;
    linksSubtitle: string;
  };
}

export const LEGAL_CONTENT: Record<LegalLang, LegalUiCopy> = {
  en: {
    langLabel: 'English',
    navHome: 'Book a ride',
    navPrivacy: 'Privacy Policy',
    navTerms: 'Terms of Service',
    navSupport: 'Support',
    backToBooking: 'Back to booking',
    lastUpdatedLabel: 'Last updated',
    effectiveDate: 'December 22, 2026',
    entityCardTitle: 'Legal Entity & Data Controller',
    entityFields: {
      brand: 'Service / Brand',
      legalName: 'Legal Name',
      legalForm: 'Legal Form',
      idNumber: 'Tax / Identification Number',
      registrationDate: 'Registration Date',
      authority: 'Registering Authority',
      address: 'Registered Address',
      phones: 'Dispatch & Support Phones',
      website: 'Official Website',
    },
    entityValues: {
      brand: `${LEGAL_ENTITY.brandEn} (${LEGAL_ENTITY.brandKa})`,
      legalName: `${LEGAL_ENTITY.legalNameEn} (${LEGAL_ENTITY.legalNameKa})`,
      legalForm: LEGAL_ENTITY.legalFormEn,
      authority: LEGAL_ENTITY.registeringAuthorityEn,
      address: LEGAL_ENTITY.addressEn,
    },
    footerCopy: '© 2026 Green Taxi · IE Sopio Gugutishvili (ID 59001039860)',
    privacy: {
      title: 'Privacy Policy',
      metaDescription: 'Privacy Policy for Green Taxi (Gori – Tbilisi) mobile applications (iOS & Android) and green-taxi.ge.',
      eyebrow: 'Green Taxi · iOS, Android & Web',
      subtitle:
        'How Individual Entrepreneur Sopio Gugutishvili (“Green Taxi”, ID 59001039860) collects, uses, stores, and deletes information when you book intercity rides or parcel deliveries between Gori and Tbilisi.',
      highlights: [
        'No account registration or password required',
        'No GPS or background location tracking',
        'No advertising SDKs or cross-app tracking',
        'Pay on arrival — no card data collected',
      ],
      tableTitle: 'Summary of Data Collected',
      tableHeaders: ['Data Category', 'Exact Details', 'Purpose', 'Retention'],
      tableRows: [
        {
          category: 'Contact Information',
          details: 'Mobile phone number (e.g., +995 5XX XX XX XX)',
          purpose: 'Confirm bookings, coordinate pickup with the operator/driver, and handle cancellations or support requests.',
          retention: 'Retained for operational records, customer support, and Georgian tax/legal compliance; deletable upon verified request.',
        },
        {
          category: 'Pickup Address',
          details: 'Street and house number in Gori manually entered by the user',
          purpose: 'Dispatch the assigned driver to pick up the passenger or parcel.',
          retention: 'Stored with the booking record; deletable upon verified request.',
        },
        {
          category: 'Trip Details',
          details: 'Route (Gori → Tbilisi), date, departure time, seat count (1–8), service type (passenger, whole car, parcel), optional luggage or pet flags',
          purpose: 'Schedule trips, manage vehicle capacity, and assign an appropriate vehicle.',
          retention: 'Stored with the booking record.',
        },
        {
          category: 'Push Notification Token (Optional)',
          details: 'Expo Push Token (iOS/Android) or Web Push subscription (web), strictly opt-in',
          purpose: 'Send operator confirmation or decline alerts, departure reminders (1 hour & 15 minutes prior), and optional Green Taxi service announcements.',
          retention: 'Booking-specific tokens auto-expire after 3 days; device notification tokens stay active until you turn off notifications in the app or the device becomes inactive.',
        },
        {
          category: 'Technical Security Data',
          details: 'IP address (short-lived rate-limiting window) and standard HTTPS hosting logs',
          purpose: 'Prevent booking spam, abuse, and unauthorized access.',
          retention: 'Rate-limit entries expire automatically within 15 minutes.',
        },
      ],
      sections: [
        {
          id: 'scope',
          heading: '1. Who We Are & Scope',
          paragraphs: [
            'This Privacy Policy applies to the Green Taxi mobile applications for iOS and Android (package ID: ge.greentaxi.passenger, App Store name: Green Taxi Gori) and the official website at https://green-taxi.ge.',
            'The service is operated by Individual Entrepreneur Sopio Gugutishvili (Identification Number: 59001039860, registered on 08/08/2016 by the LEPL National Agency of Public Registry of Georgia, legal address: Village Gugutiaantkari, Gori Municipality, Georgia).',
          ],
        },
        {
          id: 'no-account',
          heading: '2. No Account Required & Private Booking Links',
          paragraphs: [
            'Green Taxi does not require you to create an account, username, or password. When you submit a booking request, our server generates a unique, high-entropy private booking link (/booking/<id>#<token>). Only a cryptographic SHA-256 hash of that token is stored on our server.',
            'On mobile devices, your private booking receipts, last entered phone number and Gori pickup address (saved purely for convenience on future bookings), notification preference, and chosen interface language (Georgian, English, or Russian) are stored exclusively on your device inside encrypted OS storage (iOS Keychain / Android Keystore via Expo SecureStore, accessible only when unlocked on that device). Keep your private booking link confidential—anyone who possesses it can view or cancel that booking.',
          ],
        },
        {
          id: 'what-we-do-not-collect',
          heading: '3. Data We Do NOT Collect',
          paragraphs: [
            'Green Taxi is built around strict data minimization. We do not collect, request, or access any of the following:',
          ],
          bullets: [
            'Location / GPS permissions: The app never requests device location. Pickup addresses are typed manually by you.',
            'Advertising or cross-app tracking: We do not use the iOS Advertising Identifier (IDFA), Android Advertising ID, ad networks, or third-party behavioral analytics.',
            'Payment card or financial data: Fares are paid directly on arrival. No card numbers or banking details are entered or stored in the app or website.',
            'Sensitive device permissions: The app does not access your microphone, camera, contacts, photos, or external file storage. The only optional OS permission is Push Notifications (POST_NOTIFICATIONS on Android / UNUserNotificationCenter on iOS).',
          ],
        },
        {
          id: 'how-we-use',
          heading: '4. How We Use Your Information',
          paragraphs: ['We process your data solely to provide and secure our intercity transport service:'],
          bullets: [
            'Receiving, reviewing, and confirming or declining your Gori → Tbilisi trip or parcel request.',
            'Sharing your pickup address, trip details, and phone number with our dispatch operators and assigned driver so they can complete your pickup.',
            'Delivering optional push notifications when an operator confirms or declines your request, departure reminders (1 hour & 15 minutes prior), and important Green Taxi service announcements.',
            'Protecting our systems against spam, automated abuse, and unauthorized requests.',
          ],
        },
        {
          id: 'third-parties',
          heading: '5. Infrastructure & Service Providers',
          paragraphs: [
            'We do not sell, rent, or trade your personal data. We share data only with essential infrastructure providers required to operate the service under encrypted connections (HTTPS/TLS):',
          ],
          bullets: [
            'Vercel Inc. — hosts the green-taxi.ge web application and serverless API.',
            'Neon (PostgreSQL) — hosts our managed operational database over encrypted connections.',
            'Expo (650 Industries, Inc.), Apple Push Notification service (APNs), and Google Firebase Cloud Messaging (FCM) — receive only your optional push token and minimal booking decision message when you opt in to notifications.',
          ],
        },
        {
          id: 'deletion-rights',
          heading: '6. Data Deletion, Cancellation & Your Rights',
          paragraphs: [
            'Under the Law of Georgia on Personal Data Protection and applicable App Store / Google Play privacy rules, you have the right to access, correct, or request deletion of your personal data.',
            'Because Green Taxi does not create user accounts, you can manage and remove your data directly at any time:',
          ],
          bullets: [
            'Cancel an active booking: Open the booking in the mobile app (“My trips”) or via your private web link and tap Cancel (free before confirmation, or at least 60 minutes before confirmed departure).',
            'Revoke push notifications immediately: In the mobile app, open Notifications (Alerts) and tap “Turn off notifications”. This revokes both your booking and device push tokens from our server (DELETE /api/public/bookings/:id/native-push and DELETE /api/public/push-devices) and clears all scheduled local reminders.',
            'Clear all on-device data: Uninstalling the Green Taxi app immediately deletes all locally saved booking receipts, preferences, and scheduled reminders from your device.',
            'Request deletion of server booking records: Call our dispatch office at +995 597 03 80 80 or +995 370 22 80 80 and provide the phone number used for your booking. After verifying ownership of the phone number, we will delete or anonymize your personal booking records within 14 business days, except where retention is required by Georgian tax or accounting law.',
          ],
        },
        {
          id: 'children',
          heading: '7. Children’s Privacy',
          paragraphs: [
            'Our transport booking service is intended for general audiences and is not directed to children under 13. We do not knowingly collect personal information from children without parental or guardian involvement. If you believe a child submitted personal details without consent, please contact us by phone so we can promptly remove the record.',
          ],
        },
        {
          id: 'changes',
          heading: '8. Security & Policy Updates',
          paragraphs: [
            'All communication between the mobile app, web browser, and our servers uses HTTPS encryption. Private booking tokens are hashed before storage and transmitted in URL fragments or Authorization headers so they are not exposed in referrer logs.',
            'We may update this Privacy Policy to reflect operational or legal changes. The “Last updated” date at the top of this page indicates the latest revision.',
          ],
        },
      ],
    },
    terms: {
      title: 'Terms of Service',
      metaDescription: 'Terms of Service for booking Gori ↔ Tbilisi passenger and parcel transport with Green Taxi.',
      eyebrow: 'Green Taxi · Passenger & Parcel Transport',
      subtitle:
        'Terms governing the use of the Green Taxi mobile apps (iOS & Android) and green-taxi.ge operated by Individual Entrepreneur Sopio Gugutishvili (ID 59001039860).',
      highlights: [
        'Gori → Tbilisi online & in-app; Tbilisi → Gori via operator',
        'Bookings become active once confirmed by an operator',
        'Free cancellation up to 60 minutes before confirmed departure',
        'Pay on arrival — no prepayment required',
      ],
      sections: [
        {
          id: 'service',
          heading: '1. Service Overview',
          paragraphs: [
            'Green Taxi (operated by Individual Entrepreneur Sopio Gugutishvili, ID 59001039860) provides scheduled intercity passenger transport, whole-car reservations, and parcel delivery between Gori and Tbilisi (Didube terminal).',
            'Through the mobile application and https://green-taxi.ge, passengers can submit booking requests for Gori → Tbilisi departures for today or tomorrow (tomorrow’s departures open through 13:00 Georgia time; later times open at midnight Asia/Tbilisi time). Trips from Tbilisi to Gori are arranged by calling our dispatch operators directly.',
          ],
        },
        {
          id: 'confirmation',
          heading: '2. Booking Request & Operator Confirmation',
          paragraphs: [
            'Submitting a booking in the app or on the website creates a pending request (“waiting”). A booking is only valid and binding after our dispatch operator reviews availability and confirms it (“confirmed”).',
            'You are responsible for providing an accurate, reachable phone number and a clear pickup address in Gori (street name, house number, and landmark if needed), as well as declaring extra luggage, pets, parcel delivery, or whole-car requests accurately.',
          ],
        },
        {
          id: 'cancellation',
          heading: '3. Cancellation Policy',
          paragraphs: [
            'Before operator confirmation: You may cancel a pending request at any time free of charge directly in the app or via your private booking link.',
            'After operator confirmation: You may cancel a confirmed booking free of charge at least 60 minutes before the confirmed departure time.',
            'Late cancellation (less than 60 minutes before departure) or no-show: Because seats or a vehicle have been reserved for you, the fare remains payable for cancellations made less than 60 minutes before departure. For urgent changes within 60 minutes of departure, please call our office immediately at +995 597 03 80 80 or +995 370 22 80 80.',
          ],
        },
        {
          id: 'payment',
          heading: '4. Fares & Payment',
          paragraphs: [
            'Green Taxi does not process online or in-app card payments. All fares for passenger seats, whole-car trips, and parcels are paid directly on arrival / on site according to our current service tariffs. Please confirm the fare with the operator or driver for whole-car reservations, oversized luggage, or special parcel requests.',
          ],
        },
        {
          id: 'private-links',
          heading: '5. Private Booking Links & Acceptable Use',
          paragraphs: [
            'Each online or in-app booking generates a private management link. You are responsible for keeping this link private. Anyone with the link can view trip details and cancel the booking.',
            'You agree not to submit fraudulent or spam bookings, impersonate other passengers, or attempt to disrupt or overload the Green Taxi platform. We reserve the right to decline or cancel bookings that appear fraudulent or abusive.',
          ],
        },
        {
          id: 'liability',
          heading: '6. Service Reliability & Liability',
          paragraphs: [
            'We strive to maintain punctual departures and accurate schedules, but actual pickup and travel times may vary due to traffic, weather, road works, or force majeure events. Green Taxi is not liable for indirect losses resulting from reasonable traffic delays or missed onward connections.',
            'For parcel deliveries, senders are responsible for proper packaging and ensuring the contents comply with Georgian law (prohibited, hazardous, or illegal items are not accepted).',
          ],
        },
        {
          id: 'governing-law',
          heading: '7. Governing Law & Contact',
          paragraphs: [
            'These Terms are governed by the laws of Georgia. Any disputes will first be addressed amicably by contacting our dispatch office at +995 597 03 80 80 or +995 370 22 80 80, and if unresolved, submitted to the competent courts of Georgia.',
          ],
        },
      ],
    },
    support: {
      title: 'Support & Contact',
      metaDescription: 'Customer support, dispatch phone numbers, cancellation rules, and data deletion help for Green Taxi (Gori ↔ Tbilisi).',
      eyebrow: 'Green Taxi · Passenger Support',
      subtitle:
        'Need help with a booking, cancellation, Tbilisi → Gori departure, parcel delivery, or a privacy/data request? Contact our Gori dispatch office directly.',
      callTitle: 'Call Dispatch & Support',
      callSubtitle: 'Daily passenger support for Gori ↔ Tbilisi routes',
      mobileLabel: 'Mobile Dispatch (Primary)',
      mobileNote: 'Bookings, urgent changes & support',
      landlineLabel: 'Gori Office Landline',
      landlineNote: 'Direct city line in Gori',
      serviceTitle: 'How Booking Works',
      serviceBullets: [
        'Gori → Tbilisi: Book online at green-taxi.ge or in the Green Taxi mobile app for today or tomorrow (up to 13:00 Georgia time; later departures open at 00:00).',
        'Tbilisi → Gori: Call our operators directly on +995 597 03 80 80 or +995 370 22 80 80 to reserve a seat or parcel pickup.',
        'Extras supported: 1–8 passenger seats, luggage, traveling with a pet, parcel delivery, or reserving an entire car.',
        'Payment: Pay on arrival directly — no online card entry required.',
      ],
      cancellationTitle: 'Cancellation Policy',
      cancellationParagraphs: [
        'Pending bookings (before operator confirmation) can be cancelled free of charge at any time from “My trips” in the app or your private web link.',
        'Confirmed bookings can be cancelled free of charge up to 60 minutes before the confirmed departure time. Within 60 minutes of departure, please call our office at +995 597 03 80 80 — late cancellations remain payable.',
      ],
      deletionTitle: 'Privacy & Data Deletion Requests',
      deletionParagraphs: [
        'Green Taxi does not require user accounts. You can turn off push notifications anytime inside the app (Alerts → Turn off notifications), and uninstalling the app removes all locally stored booking links and preferences.',
        'To request deletion or correction of server-side booking records associated with your phone number, call +995 597 03 80 80 or +995 370 22 80 80. Verified requests are processed within 14 business days.',
      ],
      faqTitle: 'Frequently Asked Questions',
      faqs: [
        {
          question: 'How do I know my booking is confirmed?',
          answer:
            'After you submit a request, an operator reviews it and confirms or declines it. If you enable optional notifications in the app, you will receive an instant push alert. You can also check the live status anytime under “My trips”.',
        },
        {
          question: 'Can I view my booking on another phone?',
          answer:
            'Yes. Open your booking details, tap “Copy link”, and paste that private link into “My trips → Open a private link” on another device (or open it in a browser). Keep this link private because anyone with it can view or cancel the booking.',
        },
        {
          question: 'Why are tomorrow’s afternoon times not visible yet?',
          answer:
            'Tomorrow’s schedule opens in advance through 13:00 Georgia time (Asia/Tbilisi). Later departure slots for tomorrow open automatically at midnight (00:00) Georgia time.',
        },
        {
          question: 'How do I book from Tbilisi back to Gori?',
          answer:
            'Tbilisi → Gori trips are coordinated directly by phone so the operator can confirm your exact Tbilisi pickup stop. Call +995 597 03 80 80 or +995 370 22 80 80.',
        },
        {
          question: 'How do I turn off notifications?',
          answer:
            'In the Green Taxi mobile app, go to My trips → Notifications (Alerts) and tap “Turn off notifications”. This immediately removes your device push token from our server and cancels local departure reminders.',
        },
      ],
      linksTitle: 'Helpful Links',
      linksSubtitle: 'Review our policies or start a new booking:',
    },
  },
  ka: {
    langLabel: 'ქართული',
    navHome: 'დაჯავშნა',
    navPrivacy: 'კონფიდენციალურობა',
    navTerms: 'წესები და პირობები',
    navSupport: 'მხარდაჭერა',
    backToBooking: 'დაჯავშნაზე დაბრუნება',
    lastUpdatedLabel: 'ბოლო განახლება',
    effectiveDate: '22 დეკემბერი, 2026',
    entityCardTitle: 'იურიდიული პირი და მონაცემთა დამმუშავებელი',
    entityFields: {
      brand: 'სერვისი / ბრენდი',
      legalName: 'საფირმო სახელწოდება',
      legalForm: 'სამართლებრივი ფორმა',
      idNumber: 'საიდენტიფიკაციო ნომერი',
      registrationDate: 'რეგისტრაციის თარიღი',
      authority: 'მარეგისტრირებელი ორგანო',
      address: 'იურიდიული მისამართი',
      phones: 'ოფისისა და მხარდაჭერის ტელეფონები',
      website: 'ოფიციალური ვებგვერდი',
    },
    entityValues: {
      brand: `${LEGAL_ENTITY.brandKa} (${LEGAL_ENTITY.brandEn})`,
      legalName: LEGAL_ENTITY.legalNameKa,
      legalForm: LEGAL_ENTITY.legalFormKa,
      authority: LEGAL_ENTITY.registeringAuthorityKa,
      address: LEGAL_ENTITY.addressKa,
    },
    footerCopy: '© 2026 მწვანე ტაქსი (Green Taxi) · ი/მ სოფიო გუგუტიშვილი (ს/კ 59001039860)',
    privacy: {
      title: 'კონფიდენციალურობის პოლიტიკა',
      metaDescription: 'მწვანე ტაქსის (Green Taxi) მობილური აპლიკაციების (iOS და Android) და green-taxi.ge-ის კონფიდენციალურობის პოლიტიკა.',
      eyebrow: 'მწვანე ტაქსი · iOS, Android და ვები',
      subtitle:
        'როგორ აგროვებს, იყენებს, ინახავს და შლის პერსონალურ მონაცემებს ინდივიდუალური მეწარმე სოფიო გუგუტიშვილი („მწვანე ტაქსი“, ს/კ 59001039860) გორი ↔ თბილისის მგზავრობისა და გზავნილების დაჯავშნისას.',
      highlights: [
        'ანგარიშის რეგისტრაცია და პაროლი არ არის საჭირო',
        'GPS და მდებარეობის თვალთვალი არ გამოიყენება',
        'რეკლამა და აპებს შორის თრექინგი არ არსებობს',
        'გადახდა ადგილზე — ბარათის მონაცემები არ ინახება',
      ],
      tableTitle: 'შეგროვებული მონაცემების შეჯამება',
      tableHeaders: ['მონაცემის ტიპი', 'კონკრეტული მონაცემები', 'მიზანი', 'შენახვის ვადა'],
      tableRows: [
        {
          category: 'საკონტაქტო ინფორმაცია',
          details: 'ტელეფონის ნომერი (მაგ.: +995 5XX XX XX XX)',
          purpose: 'ჯავშნის დადასტურება, მგზავრთან ან მძღოლთან დაკავშირება, გაუქმებისა და მხარდაჭერის მართვა.',
          retention: 'ინახება საოპერაციო და კანონით განსაზღვრული ვადით; შესაძლებელია წაშლა დადასტურებული მოთხოვნის საფუძველზე.',
        },
        {
          category: 'აყვანის მისამართი',
          details: 'მომხმარებლის მიერ ხელით შეყვანილი ქუჩა და სახლის ნომერი გორში',
          purpose: 'მძღოლის გამოგზავნა მგზავრის ან ამანათის ასაყვანად.',
          retention: 'ინახება ჯავშნის ჩანაწერთან ერთად; ექვემდებარება წაშლას მოთხოვნით.',
        },
        {
          category: 'მგზავრობის დეტალები',
          details: 'მიმართულება (გორი → თბილისი), თარიღი, გასვლის დრო, ადგილების რაოდენობა (1–8), სერვისის ტიპი (მგზავრი, მთლიანი მანქანა, გზავნილი), ბარგის ან ცხოველის მონიშვნა',
          purpose: 'რეისის დაგეგმვა, ადგილების მართვა და შესაბამისი მანქანის დანიშვნა.',
          retention: 'ინახება ჯავშნის ჩანაწერთან ერთად.',
        },
        {
          category: 'Push შეტყობინების ტოკენი (არჩევითი)',
          details: 'Expo Push Token (iOS/Android) ან ბრაუზერის Web Push გამოწერა — მხოლოდ თქვენი თანხმობით',
          purpose: 'ოპერატორის პასუხის (დადასტურება/უარყოფა), გასვლამდე შეხსენებების (1 სთ და 15 წთ ადრე) და მწვანე ტაქსის მნიშვნელოვანი სერვისული შეტყობინებების გამოგზავნა.',
          retention: 'ჯავშნის ტოკენი იშლება 3 დღეში; მოწყობილობის ტოკენი ინახება მანამ, სანამ აპში შეტყობინებებს არ გამორთავთ ან მოწყობილობა არ გახდება არააქტიური.',
        },
        {
          category: 'ტექნიკური უსაფრთხოება',
          details: 'IP მისამართი (დროებითი მოთხოვნების ლიმიტისთვის) და ჰოსტინგის HTTPS ლოგები',
          purpose: 'სპამის, ბოროტად გამოყენებისა და არაავტორიზებული წვდომის პრევენცია.',
          retention: 'ლიმიტის ჩანაწერები ავტომატურად იშლება მაქსიმუმ 15 წუთში.',
        },
      ],
      sections: [
        {
          id: 'scope',
          heading: '1. ვინ ვართ და მოქმედების სფერო',
          paragraphs: [
            'წინამდებარე კონფიდენციალურობის პოლიტიკა ვრცელდება Green Taxi-ის („მწვანე ტაქსი“) iOS და Android მობილურ აპლიკაციებზე (პაკეტი: ge.greentaxi.passenger, App Store-ის სახელი: Green Taxi Gori) და ოფიციალურ ვებგვერდზე https://green-taxi.ge.',
            'სერვისის მფლობელი და მონაცემთა დამმუშავებელია ინდივიდუალური მეწარმე სოფიო გუგუტიშვილი (საიდენტიფიკაციო ნომერი: 59001039860, რეგისტრირებულია 08/08/2016 წელს სსიპ საჯარო რეესტრის ეროვნული სააგენტოს მიერ; იურიდიული მისამართი: საქართველო, გორის რაიონი, ს. გუგუტიაანთ კარი).',
          ],
        },
        {
          id: 'no-account',
          heading: '2. ანგარიშის გარეშე მუშაობა და პირადი ბმული',
          paragraphs: [
            'Green Taxi არ ითხოვს ანგარიშის შექმნას, ელფოსტას ან პაროლს. ჯავშნის გაგზავნისას სერვერი ქმნის უნიკალურ პირად ბმულს (/booking/<id>#<token>). სერვერზე ინახება მხოლოდ ამ ტოკენის კრიპტოგრაფიული SHA-256 ჰეში.',
            'მობილურ აპლიკაციაში თქვენი ჯავშნების პირადი ქვითრები, ბოლო შეყვანილი ტელეფონის ნომერი და აყვანის მისამართი (მომდევნო ჯავშნების გასამარტივებლად), შეტყობინებების პარამეტრები და არჩეული ენა (ქართული, ინგლისური, რუსული) ინახება მხოლოდ თქვენს ტელეფონში, დაშიფრულ სისტემურ საცავში (iOS Keychain / Android Keystore — Expo SecureStore). შეინახეთ პირადი ბმული საიდუმლოდ, რადგან მის მფლობელს შეუძლია ჯავშნის ნახვა და გაუქმება.',
          ],
        },
        {
          id: 'what-we-do-not-collect',
          heading: '3. რა მონაცემებს არ ვაგროვებთ',
          paragraphs: ['ჩვენ ვიცავთ მონაცემთა მინიმიზაციის პრინციპს. Green Taxi არ აგროვებს და არ ითხოვს:'],
          bullets: [
            'GPS და გეოლოკაციის ნებართვას — აყვანის მისამართს თავად წერთ ტექსტურ ველში.',
            'სარეკლამო იდენტიფიკატორებს (IDFA/AAID), რეკლამის SDK-ებს ან მომხმარებლის თვალთვალს სხვა აპებში.',
            'საბანკო ბარათის ან გადახდის რეკვიზიტებს — მგზავრობის საფასურს იხდით ადგილზე.',
            'მიკროფონზე, კამერაზე, კონტაქტებზე, ფოტოებზე ან მეხსიერების ფაილებზე წვდომას. ერთადერთი არჩევითი ნებართვაა Push შეტყობინებები.',
          ],
        },
        {
          id: 'how-we-use',
          heading: '4. როგორ ვიყენებთ მონაცემებს',
          paragraphs: ['თქვენი მონაცემები მუშავდება მხოლოდ მგზავრობისა და გზავნილის მომსახურების შესასრულებლად:'],
          bullets: [
            'გორი → თბილისის განაცხადის მიღება, ოპერატორის მიერ გადამოწმება და დადასტურება.',
            'აყვანის მისამართის, ტელეფონისა და რეისის დეტალების გადაცემა ოპერატორისა და დანიშნული მძღოლისთვის.',
            'თქვენი თანხმობის შემთხვევაში, ოპერატორის პასუხის, გამგზავრების შეხსენებების (1 სთ / 15 წთ ადრე) და სერვისული განცხადებების Push შეტყობინებების გაგზავნა.',
            'სისტემის დაცვა სპამისა და არასანქცირებული მოთხოვნებისგან.',
          ],
        },
        {
          id: 'third-parties',
          heading: '5. ტექნიკური პარტნიორები და ინფრასტრუქტურა',
          paragraphs: [
            'ჩვენ არ ვყიდით და არ გადავცემთ თქვენს მონაცემებს მესამე პირებს მარკეტინგული მიზნებისთვის. მონაცემები მუშავდება მხოლოდ სერვისის ფუნქციონირებისთვის აუცილებელ დაცულ (HTTPS/TLS) სისტემებში:',
          ],
          bullets: [
            'Vercel Inc. — ვებგვერდის (green-taxi.ge) და API სერვერის ჰოსტინგი.',
            'Neon (PostgreSQL) — ჯავშნების მონაცემთა ბაზის დაცული ჰოსტინგი.',
            'Expo (650 Industries, Inc.), Apple Push Notification service (APNs) და Google Firebase Cloud Messaging (FCM) — მხოლოდ იმ შემთხვევაში, თუ თავად ჩართავთ შეტყობინებებს.',
          ],
        },
        {
          id: 'deletion-rights',
          heading: '6. მონაცემების წაშლა, გაუქმება და თქვენი უფლებები',
          paragraphs: [
            'საქართველოს „პერსონალურ მონაცემთა დაცვის შესახებ“ კანონის შესაბამისად, გაქვთ უფლება მოითხოვოთ თქვენი მონაცემების გაცნობა, გასწორება ან წაშლა.',
            'რადგან აპლიკაციაში ანგარიში არ იქმნება, მონაცემების მართვა და წაშლა შეგიძლიათ მარტივად:',
          ],
          bullets: [
            'ჯავშნის გაუქმება: გახსენით „ჩემი მგზავრობები“ ან პირადი ვებ-ბმული და გააუქმეთ ჯავშანი (უფასოა დადასტურებამდე ნებისმიერ დროს, ხოლო დადასტურების შემდეგ — რეისამდე მინიმუმ 60 წუთით ადრე).',
            'შეტყობინებების გამორთვა: აპში გადადით „შეტყობინებებში“ და დააჭირეთ „შეტყობინებების გამორთვა“ — როგორც ჯავშნის, ისე მოწყობილობის ტოკენი მყისიერად წაიშლება სერვერიდან და გაუქმდება შეხსენებები.',
            'მოწყობილობის მონაცემების წაშლა: აპლიკაციის წაშლისას (Uninstall) ყველა ლოკალურად შენახული ბმული და პარამეტრი ავტომატურად იშლება.',
            'სერვერიდან მონაცემების წაშლის მოთხოვნა: დაგვიკავშირდით ოფისის ნომრებზე +995 597 03 80 80 ან +995 370 22 80 80 და მიუთითეთ ჯავშანში გამოყენებული ტელეფონის ნომერი. ნომრის დადასტურების შემდეგ მოთხოვნა შესრულდება მაქსიმუმ 14 სამუშაო დღეში (საქართველოს კანონმდებლობით სავალდებულო საგადასახადო ჩანაწერების გარდა).',
          ],
        },
        {
          id: 'children',
          heading: '7. არასრულწლოვანთა კონფიდენციალურობა',
          paragraphs: [
            'სერვისი განკუთვნილია ზოგადი აუდიტორიისთვის და მიზანმიმართულად არ აგროვებს 13 წლამდე ბავშვების პერსონალურ მონაცემებს. თუ ფიქრობთ, რომ არასრულწლოვანმა მშობლის თანხმობის გარეშე გაგზავნა მონაცემები, დაგვიკავშირდით და ჩანაწერს დაუყოვნებლივ წავშლით.',
          ],
        },
        {
          id: 'changes',
          heading: '8. უსაფრთხოება და პოლიტიკის განახლება',
          paragraphs: [
            'მობილურ აპს, ბრაუზერსა და სერვერს შორის ყველა კავშირი დაცულია HTTPS შიფრაციით. პოლიტიკის განახლების შემთხვევაში, განახლებული ვერსია და თარიღი გამოქვეყნდება ამ გვერდზე.',
          ],
        },
      ],
    },
    terms: {
      title: 'მომსახურების წესები და პირობები',
      metaDescription: 'მწვანე ტაქსის (Green Taxi) გორი ↔ თბილისის მგზავრობისა და გზავნილების დაჯავშნის წესები და პირობები.',
      eyebrow: 'მწვანე ტაქსი · მგზავრობა და გზავნილები',
      subtitle:
        'წესები, რომლებიც არეგულირებს Green Taxi-ის მობილური აპლიკაციების (iOS, Android) და green-taxi.ge-ის გამოყენებას (ი/მ სოფიო გუგუტიშვილი, ს/კ 59001039860).',
      highlights: [
        'გორი → თბილისი აპში და საიტზე; თბილისი → გორი ოპერატორთან',
        'ჯავშანი ძალაში შედის ოპერატორის დადასტურების შემდეგ',
        'უფასო გაუქმება დადასტურებულ რეისამდე მინიმუმ 60 წუთით ადრე',
        'გადახდა ადგილზე — წინასწარი ონლაინ გადახდის გარეშე',
      ],
      sections: [
        {
          id: 'service',
          heading: '1. მომსახურების აღწერა',
          paragraphs: [
            '„მწვანე ტაქსი“ (ი/მ სოფიო გუგუტიშვილი, ს/კ 59001039860) ახორციელებს რეგულარულ სამგზავრო გადაყვანებს, მთლიანი მანქანის დაჯავშნასა და ამანათების გადაზიდვას გორი ↔ თბილისის (დიდუბე) მიმართულებით.',
            'მობილურ აპლიკაციასა და https://green-taxi.ge-ზე შესაძლებელია გორი → თბილისის რეისის დაჯავშნა დღეს ან ხვალ (ხვალინდელი რეისები წინასწარ ღიაა 13:00-ის ჩათვლით, ხოლო დანარჩენი საათები იხსნება საქართველოს დროით 00:00-ზე). თბილისი → გორის მიმართულებაზე ჯავშანი ხორციელდება ოპერატორთან დარეკვით.',
          ],
        },
        {
          id: 'confirmation',
          heading: '2. განაცხადი და ოპერატორის დადასტურება',
          paragraphs: [
            'აპში ან საიტზე გაგზავნილი განაცხადი იღებს „მოლოდინში“ სტატუსს. ჯავშანი ითვლება დადასტურებულად მხოლოდ ოპერატორის მიერ მისი გადამოწმებისა და დადასტურების შემდეგ.',
            'მგზავრი პასუხისმგებელია მოქმედი ტელეფონის ნომრის, გორში აყვანის ზუსტი მისამართისა და დამატებითი პირობების (ბარგი, ცხოველი, ამანათი, მთლიანი მანქანა) სწორად მითითებაზე.',
          ],
        },
        {
          id: 'cancellation',
          heading: '3. გაუქმების პირობები',
          paragraphs: [
            'დადასტურებამდე: მოლოდინში მყოფი განაცხადის გაუქმება უფასოა ნებისმიერ დროს აპლიკაციიდან ან პირადი ბმულიდან.',
            'დადასტურების შემდეგ: დადასტურებული ჯავშნის უფასოდ გაუქმება შესაძლებელია დადასტურებულ გასვლის დრომდე მინიმუმ 60 წუთით ადრე.',
            'გვიანი გაუქმება (60 წუთზე ნაკლები დროით ადრე) ან გამოუცხადებლობა: დაჯავშნილი ადგილის ან მანქანის გამო მგზავრობის საფასური გადასახდელია. გადაუდებელი ცვლილებისას დაუყოვნებლივ დაუკავშირდით ოფისს: +995 597 03 80 80 ან +995 370 22 80 80.',
          ],
        },
        {
          id: 'payment',
          heading: '4. ტარიფები და გადახდა',
          paragraphs: [
            'საიტზე და მობილურ აპლიკაციაში ონლაინ ბარათით გადახდა არ ხორციელდება. მგზავრობის ან გზავნილის საფასურს იხდით ადგილზე მოქმედი ტარიფების მიხედვით. მთლიანი მანქანის, არასტანდარტული ბარგის ან სპეციალური გზავნილის ღირებულება შეგიძლიათ დააზუსტოთ ოპერატორთან.',
          ],
        },
        {
          id: 'private-links',
          heading: '5. პირადი ბმული და კეთილსინდისიერი გამოყენება',
          paragraphs: [
            'თითოეულ ონლაინ ჯავშანს ენიჭება პირადი ბმული. შეინახეთ იგი საიდუმლოდ — ბმულის ნებისმიერ მფლობელს შეუძლია ჯავშნის ნახვა და გაუქმება.',
            'აკრძალულია ყალბი განაცხადების გაგზავნა, სპამი ან სერვისის ტექნიკური მუშაობის შეფერხება. კომპანია იტოვებს უფლებას უარყოს საეჭვო ან არაკეთილსინდისიერი განაცხადები.',
          ],
        },
        {
          id: 'liability',
          heading: '6. პასუხისმგებლობა',
          paragraphs: [
            'ჩვენ ვცდილობთ ზუსტად დავიცვათ განრიგი, თუმცა საგზაო მოძრაობის, ამინდის ან ფორსმაჟორული გარემოებების გამო შესაძლებელია მცირე გადახრები. კომპანია არ არის პასუხისმგებელი საგზაო შეფერხებით გამოწვეულ არაპირდაპირ ზარალზე.',
            'გზავნილის გამგზავნი პასუხისმგებელია სათანადო შეფუთვასა და იმაზე, რომ გზავნილი არ შეიცავს საქართველოს კანონმდებლობით აკრძალულ ან სახიფათო ნივთებს.',
          ],
        },
        {
          id: 'governing-law',
          heading: '7. მოქმედი სამართალი და კონტაქტი',
          paragraphs: [
            'წესები რეგულირდება საქართველოს კანონმდებლობით. ნებისმიერი საკითხის ან პრეტენზიის შემთხვევაში დაგვიკავშირდით: +995 597 03 80 80 ან +995 370 22 80 80.',
          ],
        },
      ],
    },
    support: {
      title: 'მხარდაჭერა და კონტაქტი',
      metaDescription: 'მწვანე ტაქსის (Green Taxi) საკონტაქტო ნომრები, დაჯავშნის და გაუქმების ინსტრუქცია და მონაცემთა წაშლის მოთხოვნა.',
      eyebrow: 'მწვანე ტაქსი · მგზავრების მხარდაჭერა',
      subtitle:
        'გჭირდებათ დახმარება ჯავშანთან, გაუქმებასთან, თბილისი → გორის რეისთან, გზავნილთან ან პირადი მონაცემების წაშლასთან დაკავშირებით? დაუკავშირდით გორის ოფისს.',
      callTitle: 'დაუკავშირდით ოპერატორს',
      callSubtitle: 'ყოველდღიური მხარდაჭერა გორი ↔ თბილისის მიმართულებაზე',
      mobileLabel: 'მობილური (ძირითადი)',
      mobileNote: 'ჯავშნები, ცვლილებები და მხარდაჭერა',
      landlineLabel: 'ქალაქის ნომერი (გორი)',
      landlineNote: 'გორის ოფისის პირდაპირი ხაზი',
      serviceTitle: 'როგორ მუშაობს დაჯავშნა',
      serviceBullets: [
        'გორი → თბილისი: დაჯავშნეთ green-taxi.ge-ზე ან Green Taxi აპლიკაციაში დღეს ან ხვალ (ხვალინდელი რეისები ღიაა 13:00-ის ჩათვლით; დანარჩენი საათები იხსნება 00:00-ზე).',
        'თბილისი → გორი: დასაჯავშნად დარეკეთ +995 597 03 80 80 ან +995 370 22 80 80.',
        'ხელმისაწვდომი სერვისები: 1–8 სამგზავრო ადგილი, ბარგი, ცხოველი, ამანათი ან მთლიანი მანქანა.',
        'გადახდა: საფასურს იხდით ადგილზე — საბანკო ბარათის შეყვანა საჭირო არ არის.',
      ],
      cancellationTitle: 'გაუქმების წესი',
      cancellationParagraphs: [
        'დადასტურებამდე განაცხადის გაუქმება უფასოა ნებისმიერ დროს აპლიკაციის „ჩემი მგზავრობები“ განყოფილებიდან ან პირადი ვებ-ბმულიდან.',
        'დადასტურებული ჯავშნის უფასოდ გაუქმება შეგიძლიათ რეისამდე მინიმუმ 60 წუთით ადრე. 60 წუთზე ნაკლები დროის შემთხვევაში დარეკეთ +995 597 03 80 80 — გვიანი გაუქმებისას საფასური გადასახდელია.',
      ],
      deletionTitle: 'კონფიდენციალურობა და მონაცემების წაშლა',
      deletionParagraphs: [
        'Green Taxi არ ქმნის მომხმარებლის ანგარიშებს. Push შეტყობინებების გამორთვა ნებისმიერ დროს შეგიძლიათ აპში („შეტყობინებები → გამორთვა“), ხოლო აპის წაშლისას ყველა ლოკალური ჩანაწერი იშლება.',
        'სერვერზე შენახული ჯავშნის ჩანაწერების წაშლის ან გასწორების მოსათხოვად დაგვიკავშირდით +995 597 03 80 80 ან +995 370 22 80 80. დადასტურებული მოთხოვნა შესრულდება 14 სამუშაო დღეში.',
      ],
      faqTitle: 'ხშირად დასმული კითხვები',
      faqs: [
        {
          question: 'როგორ გავიგო, დადასტურდა თუ არა ჩემი ჯავშანი?',
          answer:
            'განაცხადის გაგზავნის შემდეგ ოპერატორი ამოწმებს მას. თუ აპში შეტყობინებები ჩართული გაქვთ, პასუხს მიიღებთ Push შეტყობინებით; ასევე სტატუსი ყოველთვის ჩანს განყოფილებაში „ჩემი მგზავრობები“.',
        },
        {
          question: 'როგორ გავხსნა ჯავშანი სხვა ტელეფონზე?',
          answer:
            'ჯავშნის დეტალებში დააკოპირეთ „პირადი ბმული“ და ჩასვით სხვა ტელეფონზე „ჩემი მგზავრობები → პირადი ბმულით გახსნა“ ველში. ბმული საიდუმლოდ შეინახეთ.',
        },
        {
          question: 'რატომ არ ჩანს ხვალინდელი დღის 13:00-ის შემდგომი რეისები?',
          answer:
            'ხვალინდელი დღისთვის წინასწარ ხელმისაწვდომია რეისები 13:00-ის ჩათვლით. მოგვიანო საათები ავტომატურად იხსნება საქართველოს დროით შუაღამისას (00:00).',
        },
        {
          question: 'როგორ დავჯავშნო თბილისიდან გორში?',
          answer:
            'თბილისი → გორის მიმართულებაზე დასაჯავშნად და თბილისში აყვანის გაჩერების შესათანხმებლად დარეკეთ +995 597 03 80 80 ან +995 370 22 80 80.',
        },
        {
          question: 'როგორ გამოვრთო შეტყობინებები?',
          answer:
            'გახსენით „ჩემი მგზავრობები → შეტყობინებები“ და დააჭირეთ „შეტყობინებების გამორთვა“. ტოკენი მყისიერად წაიშლება სერვერიდან.',
        },
      ],
      linksTitle: 'სასარგებლო ბმულები',
      linksSubtitle: 'გაეცანით პოლიტიკას ან გადადით დაჯავშნაზე:',
    },
  },
  ru: {
    langLabel: 'Русский',
    navHome: 'Заказать',
    navPrivacy: 'Конфиденциальность',
    navTerms: 'Условия',
    navSupport: 'Поддержка',
    backToBooking: 'К оформлению заказа',
    lastUpdatedLabel: 'Обновлено',
    effectiveDate: '22 декабря 2026 г.',
    entityCardTitle: 'Юридическое лицо и оператор данных',
    entityFields: {
      brand: 'Сервис / Бренд',
      legalName: 'Наименование',
      legalForm: 'Правовая форма',
      idNumber: 'Идентификационный номер',
      registrationDate: 'Дата регистрации',
      authority: 'Регистрирующий орган',
      address: 'Юридический адрес',
      phones: 'Телефоны диспетчерской и поддержки',
      website: 'Официальный сайт',
    },
    entityValues: {
      brand: `${LEGAL_ENTITY.brandEn} (${LEGAL_ENTITY.brandKa})`,
      legalName: `${LEGAL_ENTITY.legalNameRu} (${LEGAL_ENTITY.legalNameKa})`,
      legalForm: LEGAL_ENTITY.legalFormRu,
      authority: LEGAL_ENTITY.registeringAuthorityRu,
      address: LEGAL_ENTITY.addressRu,
    },
    footerCopy: '© 2026 Green Taxi · ИП Софио Гугутишвили (ID 59001039860)',
    privacy: {
      title: 'Политика конфиденциальности',
      metaDescription: 'Политика конфиденциальности мобильных приложений Green Taxi (iOS, Android) и сайта green-taxi.ge.',
      eyebrow: 'Green Taxi · iOS, Android и веб',
      subtitle:
        'Как индивидуальный предприниматель Софио Гугутишвили («Green Taxi», ID 59001039860) собирает, использует, хранит и удаляет данные при бронировании поездок и посылок между Гори и Тбилиси.',
      highlights: [
        'Регистрация аккаунта и пароль не требуются',
        'GPS и отслеживание геолокации не используются',
        'Без рекламы и межприложенческого трекинга',
        'Оплата на месте — данные карт не собираются',
      ],
      tableTitle: 'Сводка собираемых данных',
      tableHeaders: ['Категория данных', 'Конкретные сведения', 'Цель обработки', 'Срок хранения'],
      tableRows: [
        {
          category: 'Контактные данные',
          details: 'Номер телефона (например, +995 5XX XX XX XX)',
          purpose: 'Подтверждение заказа, связь с оператором и водителем, отмена и поддержка.',
          retention: 'Хранится для операционного учёта и требований законодательства Грузии; удаляется по подтверждённому запросу.',
        },
        {
          category: 'Адрес подачи',
          details: 'Улица и номер дома в Гори, введённые пользователем вручную',
          purpose: 'Подача автомобиля к месту посадки пассажира или получения посылки.',
          retention: 'Хранится вместе с записью заказа; удаляется по подтверждённому запросу.',
        },
        {
          category: 'Детали поездки',
          details: 'Маршрут (Гори → Тбилиси), дата, время, число мест (1–8), тип услуги (пассажир, машина целиком, посылка), багаж или животное',
          purpose: 'Планирование рейсов, учёт мест и назначение автомобиля.',
          retention: 'Хранится вместе с записью заказа.',
        },
        {
          category: 'Токен push-уведомлений (по желанию)',
          details: 'Expo Push Token (iOS/Android) или Web Push подписка — только с вашего согласия',
          purpose: 'Уведомления о решении оператора (подтверждено/отклонено), напоминания за 1 час и 15 минут до отправления и важные сервисные объявления Green Taxi.',
          retention: 'Подписки по заказу удаляются через 3 дня; токен устройства хранится до отключения уведомлений в приложении или пока устройство активно.',
        },
        {
          category: 'Технические данные безопасности',
          details: 'IP-адрес (кратковременное ограничение частоты запросов) и стандартные HTTPS-логи хостинга',
          purpose: 'Защита от спама, злоупотреблений и несанкционированного доступа.',
          retention: 'Записи лимита запросов автоматически удаляются в течение 15 минут.',
        },
      ],
      sections: [
        {
          id: 'scope',
          heading: '1. Кто мы и область применения',
          paragraphs: [
            'Настоящая Политика действует для мобильных приложений Green Taxi для iOS и Android (идентификатор пакета: ge.greentaxi.passenger, название в App Store: Green Taxi Gori) и официального сайта https://green-taxi.ge.',
            'Оператором сервиса и персональных данных является Индивидуальный предприниматель Софио Гугутишвили (ID: 59001039860, зарегистрирована 08/08/2016 Национальным агентством публичного реестра Грузии; юридический адрес: Грузия, Горийский район, с. Гугутианткари).',
          ],
        },
        {
          id: 'no-account',
          heading: '2. Работа без аккаунта и личная ссылка заказа',
          paragraphs: [
            'Green Taxi не требует создания учётной записи, электронной почты или пароля. После отправки заявки сервер создаёт уникальную личную ссылку (/booking/<id>#<token>). На сервере хранится только криптографический хэш SHA-256 этого токена.',
            'В мобильном приложении квитанции заказов, последний введённый номер телефона и адрес подачи в Гори (для удобства при повторном заказе), настройки уведомлений и выбранный язык интерфейса хранятся только на вашем устройстве в защищённом хранилище ОС (iOS Keychain / Android Keystore через Expo SecureStore). Не передавайте личную ссылку третьим лицам: по ней можно просмотреть и отменить заказ.',
          ],
        },
        {
          id: 'what-we-do-not-collect',
          heading: '3. Данные, которые мы НЕ собираем',
          paragraphs: ['Мы придерживаемся принципа минимизации данных и не запрашиваем:'],
          bullets: [
            'Доступ к GPS и геолокации — адрес подачи вводится вручную.',
            'Рекламные идентификаторы (IDFA / AAID), рекламные SDK или стороннюю аналитику поведения.',
            'Данные банковских карт — оплата производится на месте.',
            'Доступ к микрофону, камере, контактам, фото или файлам устройства. Единственное необязательное разрешение ОС — уведомления.',
          ],
        },
        {
          id: 'how-we-use',
          heading: '4. Как мы используем данные',
          paragraphs: ['Данные используются исключительно для организации перевозок и защиты сервиса:'],
          bullets: [
            'Приём, проверка и подтверждение заявок по маршруту Гори → Тбилиси.',
            'Передача адреса подачи, телефона и параметров поездки оператору и назначенному водителю.',
            'Отправка push-уведомлений о решении оператора, напоминаний о выезде (за 1 час и 15 минут) и важных сервисных объявлений (если вы их включили).',
            'Защита платформы от спама и злоупотреблений.',
          ],
        },
        {
          id: 'third-parties',
          heading: '5. Инфраструктура и поставщики услуг',
          paragraphs: [
            'Мы не продаём и не передаём персональные данные в рекламных целях. Данные обрабатываются только необходимыми техническими провайдерами по защищённому соединению HTTPS/TLS:',
          ],
          bullets: [
            'Vercel Inc. — хостинг сайта green-taxi.ge и серверного API.',
            'Neon (PostgreSQL) — защищённая база данных заказов.',
            'Expo (650 Industries, Inc.), Apple Push Notification service (APNs) и Google Firebase Cloud Messaging (FCM) — только для доставки push-уведомлений при вашем согласии.',
          ],
        },
        {
          id: 'deletion-rights',
          heading: '6. Удаление данных, отмена и ваши права',
          paragraphs: [
            'В соответствии с Законом Грузии «О защите персональных данных» вы имеете право на доступ, исправление и удаление ваших данных.',
            'Поскольку учётная запись не создаётся, вы можете управлять данными напрямую:',
          ],
          bullets: [
            'Отмена заказа: откройте «Мои поездки» или личную ссылку и отмените заказ (бесплатно до подтверждения или минимум за 60 минут до подтверждённого отправления).',
            'Отключение уведомлений: перейдите в «Уведомления» в приложении и нажмите «Отключить уведомления» — токены заказа и устройства сразу удаляются с сервера, а напоминания очищаются.',
            'Удаление локальных данных: удаление приложения полностью стирает сохранённые ссылки, настройки и напоминания с устройства.',
            'Удаление записей на сервере: позвоните в офис по номеру +995 597 03 80 80 или +995 370 22 80 80 и назовите номер телефона, указанный в заказе. После подтверждения номера запрос выполняется в течение 14 рабочих дней (с учётом требований налогового законодательства Грузии).',
          ],
        },
        {
          id: 'children',
          heading: '7. Конфиденциальность детей',
          paragraphs: [
            'Сервис не предназначен специально для детей младше 13 лет. Если вы считаете, что ребёнок передал данные без согласия родителей, позвоните нам для немедленного удаления записи.',
          ],
        },
        {
          id: 'changes',
          heading: '8. Безопасность и обновления политики',
          paragraphs: [
            'Все соединения между приложением, браузером и сервером защищены HTTPS. Обновлённая редакция Политики публикуется на этой странице с указанием даты обновления.',
          ],
        },
      ],
    },
    terms: {
      title: 'Условия использования',
      metaDescription: 'Условия бронирования поездок и доставки посылок по маршруту Гори ↔ Тбилиси в Green Taxi.',
      eyebrow: 'Green Taxi · Пассажирские перевозки и посылки',
      subtitle:
        'Условия использования мобильных приложений Green Taxi (iOS, Android) и сайта green-taxi.ge (ИП Софио Гугутишвили, ID 59001039860).',
      highlights: [
        'Гори → Тбилиси онлайн и в приложении; Тбилиси → Гори по телефону',
        'Заказ действует после подтверждения оператором',
        'Бесплатная отмена минимум за 60 минут до подтверждённого рейса',
        'Оплата на месте без предоплаты картой',
      ],
      sections: [
        {
          id: 'service',
          heading: '1. Описание сервиса',
          paragraphs: [
            'Green Taxi (ИП Софио Гугутишвили, ID 59001039860) выполняет регулярные пассажирские перевозки, бронирование машины целиком и доставку посылок между Гори и Тбилиси (Дидубе).',
            'В приложении и на https://green-taxi.ge доступно бронирование по направлению Гори → Тбилиси на сегодня или на завтра (на завтра до 13:00 по времени Грузии; более поздние рейсы открываются в 00:00). Поездки Тбилиси → Гори оформляются через оператора по телефону.',
          ],
        },
        {
          id: 'confirmation',
          heading: '2. Заявка и подтверждение оператором',
          paragraphs: [
            'Отправленная заявка получает статус ожидания. Бронирование вступает в силу только после проверки и подтверждения оператором.',
            'Пассажир обязан указать действующий номер телефона, точный адрес подачи в Гори и корректно отметить дополнительные услуги (багаж, животное, посылка, машина целиком).',
          ],
        },
        {
          id: 'cancellation',
          heading: '3. Условия отмены',
          paragraphs: [
            'До подтверждения оператором: отмена бесплатна в любое время в приложении или по личной ссылке.',
            'После подтверждения: бесплатная отмена возможна не позднее чем за 60 минут до подтверждённого времени отправления.',
            'Поздняя отмена (менее чем за 60 минут до выезда) или неявка: стоимость поездки подлежит оплате. При срочных изменениях немедленно позвоните по номеру +995 597 03 80 80 или +995 370 22 80 80.',
          ],
        },
        {
          id: 'payment',
          heading: '4. Тарифы и оплата',
          paragraphs: [
            'Онлайн-оплата картой на сайте и в приложении не производится. Стоимость поездки или доставки оплачивается на месте по действующим тарифам.',
          ],
        },
        {
          id: 'private-links',
          heading: '5. Личная ссылка и добросовестное использование',
          paragraphs: [
            'Храните личную ссылку заказа в секрете — любой, у кого она есть, может просмотреть и отменить заказ. Запрещены ложные заявки, спам и попытки нарушить работу сервиса.',
          ],
        },
        {
          id: 'liability',
          heading: '6. Ответственность',
          paragraphs: [
            'Мы стремимся соблюдать расписание, однако дорожная обстановка, погода или форс-мажор могут вызывать задержки. Отправитель посылки несёт ответственность за упаковку и законность содержимого.',
          ],
        },
        {
          id: 'governing-law',
          heading: '7. Применимое право и контакты',
          paragraphs: [
            'Настоящие Условия регулируются законодательством Грузии. По всем вопросам обращайтесь по телефонам +995 597 03 80 80 или +995 370 22 80 80.',
          ],
        },
      ],
    },
    support: {
      title: 'Поддержка и контакты',
      metaDescription: 'Контакты диспетчерской Green Taxi (Гори ↔ Тбилиси), правила отмены, частые вопросы и удаление данных.',
      eyebrow: 'Green Taxi · Поддержка пассажиров',
      subtitle:
        'Нужна помощь с заказом, отменой, рейсом Тбилиси → Гори, доставкой посылки или удалением данных? Позвоните в диспетчерскую в Гори.',
      callTitle: 'Позвонить в диспетчерскую',
      callSubtitle: 'Ежедневная поддержка по маршруту Гори ↔ Тбилиси',
      mobileLabel: 'Мобильный (основной)',
      mobileNote: 'Заказы, срочные изменения и поддержка',
      landlineLabel: 'Городской телефон (Гори)',
      landlineNote: 'Прямой городской номер офиса',
      serviceTitle: 'Как оформить заказ',
      serviceBullets: [
        'Гори → Тбилиси: бронируйте на green-taxi.ge или в приложении Green Taxi на сегодня или завтра (до 13:00 по времени Грузии; остальные рейсы открываются в 00:00).',
        'Тбилиси → Гори: позвоните оператору по номеру +995 597 03 80 80 или +995 370 22 80 80.',
        'Доступные опции: 1–8 мест, багаж, животное, посылка или машина целиком.',
        'Оплата: на месте — ввод банковской карты не требуется.',
      ],
      cancellationTitle: 'Правила отмены',
      cancellationParagraphs: [
        'До подтверждения оператором заказ можно отменить бесплатно в любое время в разделе «Мои поездки» или по личной ссылке.',
        'После подтверждения бесплатная отмена доступна минимум за 60 минут до выезда. Если до рейса осталось меньше часа, позвоните +995 597 03 80 80 — поздняя отмена подлежит оплате.',
      ],
      deletionTitle: 'Конфиденциальность и удаление данных',
      deletionParagraphs: [
        'Green Taxi не создаёт учётных записей. Push-уведомления можно отключить в приложении («Уведомления → Отключить»), а удаление приложения стирает все локальные данные.',
        'Чтобы запросить удаление или исправление записей заказов на сервере, позвоните +995 597 03 80 80 или +995 370 22 80 80. Подтверждённые запросы выполняются в течение 14 рабочих дней.',
      ],
      faqTitle: 'Частые вопросы',
      faqs: [
        {
          question: 'Как узнать, что мой заказ подтверждён?',
          answer:
            'После отправки заявки оператор проверит её и изменит статус. При включённых уведомлениях вы получите push-оповещение; статус также всегда виден в разделе «Мои поездки».',
        },
        {
          question: 'Можно ли открыть заказ на другом телефоне?',
          answer:
            'Да. Откройте детали заказа, скопируйте личную ссылку и вставьте её в разделе «Мои поездки → Открыть по личной ссылке» на другом устройстве.',
        },
        {
          question: 'Почему на завтра видны рейсы только до 13:00?',
          answer:
            'Заранее на завтра открываются рейсы до 13:00 по времени Грузии. Остальные рейсы открываются автоматически в 00:00.',
        },
        {
          question: 'Как забронировать поездку из Тбилиси в Гори?',
          answer:
            'Позвоните оператору по номеру +995 597 03 80 80 или +995 370 22 80 80, чтобы согласовать остановку посадки в Тбилиси.',
        },
        {
          question: 'Как отключить уведомления?',
          answer:
            'Откройте «Мои поездки → Уведомления» в приложении и нажмите «Отключить уведомления». Токен устройства сразу удалится с сервера.',
        },
      ],
      linksTitle: 'Полезные ссылки',
      linksSubtitle: 'Документы сервиса и оформление поездки:',
    },
  },
};

export function pageMeta(page: LegalPageKind, lang: LegalLang): { title: string; description: string } {
  const copy = LEGAL_CONTENT[lang];
  const section = copy[page];
  return {
    title: `${section.title} — Green Taxi`,
    description: section.metaDescription,
  };
}
