# Green Taxi — მობილური აპლიკაციის (iOS & Android) გამოშვებისა და აფდეითების გეგმა

## 1. მიმდინარე სტატუსი

| კომპონენტი | მნიშვნელობა / სტატუსი |
|---|---|
| **iOS App Name (ASC)** | `Green Taxi Gori` (`ge.greentaxi.passenger`) |
| **App Store Connect ID** | `6850177913` (გუნდი: `Edgar Akopov`, Team ID: `J773V8445M`) |
| **iOS TestFlight** | `1.0.0` (Build `2`) — **`IN_BETA_TESTING`** (ხელმისაწვდომია TestFlight-ში `lukakapanadze313@gmail.com`-ზე) |
| **Android Package** | `ge.greentaxi.passenger` |
| **Android Test APK** | `preview` პროფილი — აწყობილია EAS-ზე (`@infinity.ge/green-taxi-passenger`) |
| **Expo / EAS Project** | `@infinity.ge/green-taxi-passenger` (`8775cffc-3a6c-4cbf-9f9d-6bb5cc275a0c`) |
| **Production API URL** | `https://green-taxi.ge` (`EXPO_PUBLIC_SCHEDULE_PREVIEW=0`) |

---

## 2. კავშირი სერვერთან და ბაზასთან (შემოწმებულია)

მობილური აპი პირდაპირ მიბმულია ცოცხალ სერვერზე (`https://green-taxi.ge`, Vercel `api/index.ts` → PostgreSQL ბაზა) და მუშაობს **ზუსტად იმავე ბექენდსა და ბაზაზე**, რომელზეც საიტი:

- **`GET /api/public/config`** — მოაქვს გაჩერებები, დანიშნულება და ჯავშნის ფანჯარა (`today`, `tomorrow`, `serverNow`).
- **`GET /api/public/slots`** — მოაქვს ცოცხალი სლოტები და ადგილების რაოდენობა ბაზიდან.
- **`POST /api/bookings`** (`Idempotency-Key`-ით) — წერს ჯავშანს პირდაპირ `bookings` ცხრილში (`source='public'`), ქმნის პირად ტოკენს (`public_booking_access`, `gtbooking_...`) და მაშინვე ჩანს ოპერატორის პანელსა და Android-ის დისპეტჩერის აპში.
- **`GET /api/public/bookings/:id` და `POST /api/public/bookings/:id/cancel`** — კითხულობს სტატუსს (`waiting` / `confirmed` / `cancelled`) და აუქმებს ჯავშანს იმავე ტრანზაქციითა და წესებით, როგორც ვებ-ვერსია.

### რა დარჩა გასასწორებელი საჯარო გამოშვებამდე
1. **მობილური Push შეტყობინებები (`/native-push`):** დამატებულია ბექენდში (`PUT/DELETE /api/public/bookings/:id/native-push` + Expo Push API მიწოდება) და EAS-ზე მიბმულია Apple APNs Push Key (`25MKB88YW5`). ცოცხალ `https://green-taxi.ge`-ზე ასამუშავებლად საჭიროა კომიტის დაფუშვა (`main` → Vercel auto-deploy).
2. **სატესტო მისამართების შეცვლა ადმინ-პანელიდან:** ცოცხალ `/api/public/config`-ში დიდუბისა და თბილისის გაჩერებებზე ჯერ სატესტო ტექსტებია — გამოშვებამდე ადმინ-პანელიდან უნდა ჩაიწეროს რეალური მისამართები.
3. **Privacy Policy და Support URL:** საჯარო გამოშვებისთვის App Store და Google Play ითხოვენ მოქმედ ვებ-ბმულებს (მაგ. `https://green-taxi.ge/privacy` და `https://green-taxi.ge/support`).

---

## 3. როგორ მისცე სხვას წვდომა მხოლოდ ამ ერთ აპზე (რევიუზე გასაყვანად)

### A. Apple App Store Connect (iOS)
1. Account Holder (`edgar_akopov@icloud.com`) ან Admin (`bekachkhirodze1@gmail.com`) შედის:
   `https://appstoreconnect.apple.com/access/users` → **`+`**.
2. ამატებს სტორის მენეჯერის Apple ID-ს:
   - **Role:** `App Manager`
   - **Apps:** მონიშნოს **მხოლოდ `Green Taxi Gori`** *(სხვა აპებს — MOOM, FixUp, Auto Area — ვერ დაინახავს)*.
3. მენეჯერი ავსებს App Store-ის გვერდს (სახელი, აღწერა, სქრინშოთები, Age Rating, App Privacy, Privacy Policy URL), ირჩევს ატვირთულ ბილდს და უშვებს **Submit for Review**.
4. **შენიშვნა ანგარიშზე:** თუ აპი საბოლოოდ Green Taxi-ს კომპანიის საკუთარ Apple ანგარიშზე უნდა იყოს გამოქვეყნებული (და არა `Edgar Akopov`-ის სახელით), სჯობს **პირველ გამოქვეყნებამდე** შეიქმნას იქ და `lukakapanadze313@gmail.com` მოიწვიონ `Admin`-ად.

### B. Google Play Console (Android)
1. Play Console-ის მფლობელი შედის `https://play.google.com/console` → **Users and permissions → Invite new users**.
2. ამატებს **როგორც სტორის მენეჯერს, ისე `lukakapanadze313@gmail.com`-ს**:
   - **App permissions:** მხოლოდ **`Green Taxi`** (`ge.greentaxi.passenger`) — *Manage store presence* + *Release to production, exclude devices, and use Play App Signing* (ან შენთვის `Admin (all permissions)`).
3. **ოქროს წესი (Keystore):** პირველი **`.aab`** ფაილი აუცილებლად უნდა აიწყოს **ჩვენი EAS პროექტიდან**:
   ```bash
   cd mobile
   npx eas-cli build --platform android --profile production
   ```
   და ეგ `.aab` უნდა აიტვირთოს Play Console-ში. თუ სხვა keystore-ით ხელმოწერილი ბილდი აიტვირთა პირველად, შემდეგი EAS აფდეითები ზემოდან აღარ დაედება.

---

## 4. როგორ გაუშვებ აფდეითებს მომავალში (`lukakapanadze313@gmail.com`)

სანამ `lukakapanadze313@gmail.com` დამატებულია ორივე კონსოლში (`App Manager`/`Admin`) და EAS-ზე (`infinity.ge`) მიბმულია API Key `7GNT28RD37` + Android keystore, ყველა აფდეითი სრულად შენს ხელშია:

### iOS აფდეითი (TestFlight / App Store, 2FA-ს გარეშე)
```bash
cd "/Users/kapana/Desktop/infinty/green taxi/mobile"
npx eas-cli build --platform ios --profile production --non-interactive
npx eas-cli submit --platform ios --profile production --latest --non-interactive
```
შემდეგ App Store Connect → `Green Taxi Gori` → ახალი ვერსია → მიამაგრე ახალი Build → **Submit for Review**.

### Android აფდეითი (Google Play)
```bash
cd "/Users/kapana/Desktop/infinty/green taxi/mobile"
npx eas-cli build --platform android --profile production --non-interactive
```
ჩამოტვირთე `.aab` და ატვირთე Google Play Console → `Green Taxi` → **Production → Create new release** *(ან მიაბი Play Service Account JSON EAS-ზე ავტომატური `eas submit`-ისთვის)*.
