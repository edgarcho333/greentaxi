# Green Taxi — App Store & Google Play Privacy & Review Checklist

Ready-to-paste compliance declarations, URLs, and review notes for **Green Taxi (მწვანე ტაქსი)** (`ge.greentaxi.passenger`).

---

## 1. Official Legal Entity Details (Verified from NAPR Extract `B16111376`)

| Field | Georgian (Official) | English |
|---|---|---|
| **Brand / Service Name** | მწვანე ტაქსი | Green Taxi |
| **Legal / Firm Name** | სოფიო გუგუტიშვილი | Sopio Gugutishvili |
| **Legal Form** | ინდივიდუალური მეწარმე (ი/მ) | Individual Entrepreneur (IE) |
| **Tax / Identification Number** | `59001039860` | `59001039860` |
| **Registration Date** | `08/08/2016` (ამონაწერი `B16111376`) | `08/08/2016` (Extract `B16111376`) |
| **Registering Authority** | სსიპ საჯარო რეესტრის ეროვნული სააგენტო | LEPL National Agency of Public Registry, Ministry of Justice of Georgia |
| **Registered Legal Address** | საქართველო, გორის რაიონი, ს. გუგუტიაანთ კარი | Village Gugutiaantkari, Gori Municipality, Georgia |
| **Dispatch & Support Phones** | `+995 597 03 80 80` (მობ.), `+995 370 22 80 80` (გორი) | `+995 597 03 80 80` (Mobile), `+995 370 22 80 80` (Landline) |

> **Action item before final store submission:** The 2016 NAPR extract contains a malformed email (`Gugutishvili1980@.mail.ru` with an extra dot after `@`). Confirm an active, monitored support email address (e.g., `support@green-taxi.ge` or an active Gmail) for the **Contact Email** field in App Store Connect & Google Play Console.

---

## 2. Public Policy & Support URLs (Live After Deploying `main` to Vercel)

All three routes are pre-rendered into static English HTML at build time (`dist/privacy.html`, `dist/terms.html`, `dist/support.html`) so automated store bots (`curl`) receive HTTP 200 with full readable policy text, while browsers mount the interactive **EN / ქარ / РУС** switcher.

- **Privacy Policy URL:** `https://green-taxi.ge/privacy` (direct English link: `https://green-taxi.ge/privacy?lang=en`)
- **Support URL (Apple App Store Connect):** `https://green-taxi.ge/support`
- **Terms of Service URL:** `https://green-taxi.ge/terms`
- **Marketing URL (optional):** `https://green-taxi.ge`
- **In-App Access:** Available inside the mobile app under **Contacts tab (`help.tsx`)** → *Privacy Policy*, *Terms of Service*, and *Support & Data Deletion*.

---

## 3. Data Flow Inventory (Verified from Codebase)

| Data Item | Collected? | Source in Code | Transmitted To | Purpose | Retention / Deletion |
|---|---|---|---|---|---|
| **Phone Number** | Yes (when booking) | `mobile/src/api.ts` → `POST /api/bookings` | `https://green-taxi.ge` (Vercel → Neon PostgreSQL) | App Functionality (booking confirmation, operator/driver contact) | Operational & legal retention; deletable on verified phone request |
| **Physical Address (Gori pickup)** | Yes (manually typed, NO GPS) | `mobile/src/api.ts` → `POST /api/bookings` | `https://green-taxi.ge` (Vercel → Neon PostgreSQL) | App Functionality (driver pickup) | Stored with booking; deletable on verified phone request |
| **Trip Parameters** (route, date, time, seats, luggage/pet/parcel/whole-car flags) | Yes (when booking) | `POST /api/bookings` | `https://green-taxi.ge` (Vercel → Neon PostgreSQL) | App Functionality | Stored with booking |
| **Push Notification Token** (`ExpoPushToken[...]`) | Optional (strictly opt-in) | `mobile/src/push.ts` → `PUT /api/public/bookings/:id/native-push` | `https://green-taxi.ge` → Expo Push Service → APNs / FCM | App Functionality (booking decision push alerts) | Auto-expires after 3 days (`server/passenger-push-queue.ts`); revocable immediately in-app via `DELETE /api/public/bookings/:id/native-push` |
| **Local On-Device Storage** | On-device only | `mobile/src/vault.ts` (`expo-secure-store`) | Never leaves device | Private booking receipt tokens (`gtbooking_...`), UI language (`ka`/`en`/`ru`), push preference, local 1h/15m departure reminders (`mobile/src/reminders.ts`) | Cleared automatically on app uninstall |
| **Location / GPS** | **NO** | No location permission requested | — | — | — |
| **Accounts / Passwords** | **NO** | Passwordless private booking link tokens | — | — | — |
| **Payment / Card Data** | **NO** | Pay on arrival only | — | — | — |
| **Ads / IDFA / Analytics SDKs** | **NO** | Zero ad/tracking SDKs in `mobile/package.json` | — | — | — |

---

## 4. Apple App Store Connect — Ready-to-Paste Answers

### A. App Information & URLs
- **App Name:** `Green Taxi Gori`
- **Bundle ID:** `ge.greentaxi.passenger`
- **Primary Category:** `Travel` (Secondary: `Navigation` or none)
- **Privacy Policy URL:** `https://green-taxi.ge/privacy`
- **Support URL:** `https://green-taxi.ge/support`
- **Copyright:** `© 2026 IE Sopio Gugutishvili (Green Taxi)`

### B. App Privacy ("Nutrition Labels")
1. **Do you or your third-party partners collect data from this app?** → **Yes**
2. Select ONLY the following data types:
   - **Contact Info → Phone Number**
     - Purpose: **App Functionality**
     - Linked to user identity: **Yes** *(linked to the passenger's booking record)*
     - Used for Tracking: **No**
   - **Contact Info → Physical Address**
     - Purpose: **App Functionality** *(manually entered Gori pickup street address)*
     - Linked to user identity: **Yes**
     - Used for Tracking: **No**
   - **Identifiers → Device ID** *(optional — select ONLY if declaring the opt-in Expo Push Token; note Apple allows omitting ephemeral push tokens used solely for sending push notifications if not used to identify the device across sessions, or declaring Device ID → App Functionality, Linked: No, Tracking: No. Declaring Device ID as App Functionality / Not Linked / Not Tracking is the safest conservative choice.)*
     - Purpose: **App Functionality**
     - Linked to user identity: **No**
     - Used for Tracking: **No**
3. **Do NOT select:** Precise Location, Coarse Location, Financial Info, Browsing History, Search History, Usage Data, Diagnostics, Advertising Data, User ID.
4. **App Tracking Transparency (ATT):** Not required (`NSUserTrackingUsageDescription` is NOT needed because the app performs zero cross-app tracking and collects no IDFA).

### C. Export Compliance
- **Does your app use encryption?** → **Yes (standard HTTPS/TLS only — exempt)**
- **Already configured in `mobile/app.json`:** `"ios": { "config": { "usesNonExemptEncryption": false } }` (`ITSAppUsesNonExemptEncryption = false`).

### D. Age Rating
- **Age Rating:** **`4+`**
- Answer **None / No** to all content descriptors (no violence, gambling, user-generated public feeds, web browser, alcohol/tobacco, or unrestricted web access).

### E. App Review Information → Review Notes (Copy-Paste)
```text
App Overview:
Green Taxi is an intercity passenger & parcel booking app for scheduled rides between Gori and Tbilisi, Georgia (operated by IE Sopio Gugutishvili, ID 59001039860).

No Sign-In / Account Required:
The app does not require account registration or login. Passengers submit a booking request directly using their phone number and a manually entered Gori pickup address (no GPS permission is requested). A private booking link token is saved locally in iOS Keychain (expo-secure-store) so passengers can check status and cancel trips under "My trips".

How to Test Safely Without Disrupting Live Operations:
1. Switch the app language to English using the language pill at the top-right (KA / EN / RU).
2. Browse live departure times for Gori -> Tbilisi (today and tomorrow up to 13:00 Georgia time), passenger counts (1-8), and extras (Luggage, Pet, Parcel, Entire car).
3. If you submit a test booking, please enter "APP REVIEW TEST - DO NOT DISPATCH" in the pickup address field and immediately open the created booking in "My trips" to tap "Cancel" (pending bookings can be cancelled immediately free of charge).
4. Payment is made in person on arrival (no in-app purchases or digital goods).
5. Notifications are optional and only requested when booking or toggling Alerts. You can opt out anytime under My trips -> Notifications -> Turn off notifications.

Support & Privacy:
- Support URL: https://green-taxi.ge/support
- Privacy Policy: https://green-taxi.ge/privacy
- Terms of Service: https://green-taxi.ge/terms
- Dispatch Phone: +995 597 03 80 80
```

---

## 5. Google Play Console — Ready-to-Paste Answers

### A. Store Presence & Policies
- **Package Name:** `ge.greentaxi.passenger`
- **Privacy Policy URL:** `https://green-taxi.ge/privacy`
- **Category:** `Maps & Navigation` or `Travel & Local`
- **Ads Declaration:** **No, my app does not contain ads.**
- **App Access:** **All functionality is available without special access** (no login/credentials required).
- **Content Rating (IARC):** All **No** → **PEGI 3 / Everyone**.
- **Target Audience:** **18 and over** (or **13–15, 16–17, 18 and over** — do **not** select under-13 children to avoid Families Policy requirements, as booking intercity taxi transport is intended for general/adult passengers).
- **Government Apps:** **No**.
- **Financial Features:** **My app doesn't provide any financial features** (pay on arrival only).
- **Health Apps:** **My app doesn't have any health features**.

### B. Data Safety Form (Exact Checkboxes)
1. **Does your app collect or share any of the required user data types?** → **Yes**
2. **Is all of the user data collected by your app encrypted in transit?** → **Yes** *(all requests go over HTTPS/TLS to `https://green-taxi.ge` and Expo Push API)*
3. **Which of the following methods of account creation does your app support?** → **My app does not allow users to create an account**
4. **Do you provide a way for users to request that their data is deleted?** → **Yes**
   - **Data Deletion URL (if prompted):** `https://green-taxi.ge/support#data-deletion` (or `https://green-taxi.ge/privacy#deletion-rights`)
5. **Data Types Collected (NOT Shared with third parties for advertising/marketing):**
   - **Personal info → Phone number**
     - Collected: **Yes** | Shared: **No**
     - Processed ephemerally: **No**
     - Required or optional: **Required** *(for booking submission)*
     - Purpose: **App functionality**
   - **Personal info → Address**
     - Collected: **Yes** | Shared: **No**
     - Processed ephemerally: **No**
     - Required or optional: **Required** *(manually entered Gori pickup address)*
     - Purpose: **App functionality**
   - **Device or other IDs → Device or other IDs** *(Expo Push Token, strictly optional)*
     - Collected: **Yes** | Shared: **No** *(sent only to Expo/FCM as service provider solely to deliver booking decision notifications)*
     - Processed ephemerally: **No** *(stored up to 3 days or until revoked)*
     - Required or optional: **Optional** *(user can opt out anytime in-app)*
     - Purpose: **App functionality**
6. **Do NOT select:** Location (Approximate or Precise), Financial info, App activity, Web browsing, Photos/Videos, Audio, Files/Docs, Contacts, Messages, Crash logs, Diagnostics.

### C. Android Permissions Audit (`mobile/app.json`)
- **Requested:**
  - `android.permission.INTERNET` (standard network access to `https://green-taxi.ge`)
  - `android.permission.POST_NOTIFICATIONS` (optional runtime permission on Android 13+, used strictly for operator booking confirmations/declines and local 1h/15m departure reminders)
- **Explicitly Blocked in `mobile/app.json`:**
  - `android.permission.RECORD_AUDIO`
  - `android.permission.READ_EXTERNAL_STORAGE`
  - `android.permission.WRITE_EXTERNAL_STORAGE`
  - `android.permission.SYSTEM_ALERT_WINDOW`
- **No sensitive/restricted permissions** (no `ACCESS_FINE_LOCATION`, no `ACCESS_COARSE_LOCATION`, no `READ_CALL_LOG`, no `READ_CONTACTS`, no `CAMERA`, no `QUERY_ALL_PACKAGES`).

---

## 6. Pre-Launch Checklist Before Submitting Builds
- [ ] Push `main` to GitHub / Vercel so `https://green-taxi.ge/privacy`, `https://green-taxi.ge/terms`, `https://green-taxi.ge/support`, and `/api/public/bookings/:id/native-push` are live.
- [ ] Verify with `curl -I https://green-taxi.ge/privacy` → `200 OK` and `curl -s https://green-taxi.ge/privacy | grep "59001039860"`.
- [ ] Replace seed/test Didube terminal text in the Admin panel (`didubeName` / `didubeAddress`) with real production labels.
- [ ] Confirm active support email address to enter in App Store Connect & Google Play Console contact fields (and optionally add to `src/content/legalContent.ts`).
- [ ] Build final production iOS & Android binaries via EAS (`eas build --platform ios|android --profile production`) after all UI/banner updates are finalized.
