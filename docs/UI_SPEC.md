# UI/UX & Client Specification — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29  
**Design Principles:** Light-toned, high-contrast, minimal-text operational UI; mobile-first (360px viewport baseline for budget Android devices in Pakistan); `next-intl` ready for Urdu (`ur`, RTL).

---

## 1. Core Design Constraints

1. **The 45-Second Mobile Donor Rule:** Restaurant and marquee supervisors publish surplus late at night on phones. The "New Donation" screen MUST pre-fill the primary pickup location, offer 1-tap category presets (`Cooked Meals`, `Bakery`, `Sweets`, `Produce`), use large +/- steppers for quantity, provide 1-tap pickup window chips (`+1 hr`, `+2 hrs`, `+4 hrs`), and keep everything on a single scrollable mobile card. Offer "Repeat last listing". Category presets pre-fill storage and packaging; preparation time defaults to now; expiry is always entered by the donor, never guessed.
2. **Zero False Promises:** Every "Verified Organization" badge includes an info tooltip: *"Administrative registration documents verified by FoodLoop. Does not imply PFA endorsement or food safety inspection."*
3. **Honest Countdown & Server Authority:** Countdown badges show remaining time in `Asia/Karachi (PKT)` for UX clarity, but the UI gracefully handles `409 INSUFFICIENT_QUANTITY` and `409 LISTING_EXPIRED` responses by refreshing authoritative stock.
4. **Offline-Resilient Pickup Pass:** Once an NGO generates a Pickup Pass, render the QR code + giant **6-digit PIN** (`482 917`) with a **1-tap "Share to WhatsApp / Copy for Driver"** button so field drivers never need to install or log into FoodLoop.

---

## 2. Key Screens & Flows

| Screen / Route | Target Role | Key UI Elements |
| :--- | :--- | :--- |
| `/auth/login`, `/auth/register` | All | Clean email/password form + language switcher (`EN` / `UR` scaffold) |
| `/onboarding` | New User | Choose `Food Donor` vs `Recipient Organization`, enter PFA/PCC numbers, drag map pin for branch location, upload private verification documents |
| `/donor/dashboard` | Verified Donor | Active listings, incoming `REQUESTED` reservations with 1-tap **Accept / Decline** + hold countdown, "New Listing (+)" primary FAB |
| `/donor/listings/new` | Verified Donor | 45-second mobile form: Category chips, Title, Quantity + Unit, Storage condition, Allergen chips, `Prepared` / `Expiry` / `Pickup Cutoff`, **PFA 15% shelf-life block** with the latest allowed pickup time, Auto-Accept toggle, mandatory Safety Attestation checkbox |
| `/ngo/discover` | Verified NGO | **List View** sorted by distance/deadline, filters, (P1: **Leaflet Map** with fuzzed area circles), Reserve bottom-sheet generating UUID `Idempotency-Key` |
| `/ngo/reservations/[id]` | Verified NGO | Status timeline, exact pickup address & instructions (unlocked at `ACCEPTED`), **Generate Pickup Pass (QR + 6-Digit PIN)**, **Confirm Receipt** modal |
| `/donor/handover/[id]` | Verified Donor | **6-Digit PIN keypad** (P1: camera QR scanner tab), Actual Handed-Over Quantity input, Discrepancy/Dispute button (shown after handover is confirmed); if the NGO has arrived, prompt the donor to enter the PIN before handing food over |
| `/admin/verification` | `ADMIN` | Pending org queue, separate PFA License & PCC Registration cards, audited "View Document (5m link)" button, mandatory **NACTA Proscribed-List Checked** checkbox, Approve/Reject/Suspend with required reason |
| `/reports` | Donor / NGO / Admin | Date range / quarter picker, **Export PFA Schedule I/II CSV** (P1: impact cards separated by unit) |
| `/donor/listings` | Donor | All own listings with status, withdraw with reason |
| `/organization` | Org member | Verification status, rejection reason, resubmit, location |
| `/notifications` | All | Inbox, "enable alerts" prompt for Web Push |
| `/auth/forgot`, `/auth/reset`, `/auth/verify` | All | Account recovery |
| `/admin/disputes` | `ADMIN` | Both quantities, history, resolve with reason |
| `/privacy`, `/terms` | Public | Reviewed text before pilot |

---

## 3. PWA Web Push & Accessibility Baseline
- Register a lightweight Service Worker (`public/sw.js`) strictly for **Web Push notifications** (do NOT aggressively cache authenticated API JSON responses in MVP to prevent stale inventory displays).
- Every screen has loading, empty, error and offline states. A failed reserve retries with the same `Idempotency-Key`; `503 RESOURCE_BUSY` retries automatically once.
- On iPhone, Web Push works only after the site is added to the home screen; say so in the prompt.
- Minimum touch target `44x44px`; WCAG 2.1 AA color contrast; full keyboard navigation on desktop admin screens.
