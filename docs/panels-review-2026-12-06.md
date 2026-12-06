# FunAdemy logged-in panels: review, 6 December 2026

Scope: Admin (`/admin`), Instructor (`/instructor`), Parent portal (`/portal`), Family account (`/account`) and the kids' learning area (`/learn` with PIN login). This is a review only. No app code was changed.

---

## Summary for the owner

- **The base is solid.** Every panel loaded and nothing crashed. No phone page scrolls sideways. In testing, the chain from payment to kit to portal worked end to end.
- **Parents are told online classes are in person.** The parent portal says "الرياض — حضوري. تواصل معنا لتأكيد المقر…" with a Riyadh map. It says this on every class, free trial and make-up, in Arabic and in English. This must be fixed before the first family logs in.
- **The class link is missing where people need it.**
  - The instructor panel never shows the Google Meet link and has no "today's class" button.
  - In **الحجوزات**, staff can't see a trial's Meet link and have no WhatsApp button.
  - On a phone, the parent's class list breaks into one word per line once links are added.
- **All 18 January groups have the same name, "دفعة يناير ٢٠٢٧".** The screens that list groups don't show the day or time: assigning instructors, the instructor panel, and the parent's payments. That makes it easy to give an instructor the wrong group.
- **Renewals aren't ready yet. They are needed before the first renewals on 3 February.**
  - Nothing reminds parents to renew, except a banner they only see if they log in.
  - Nothing pauses a child after the 7 grace days.
  - The admin has no list of who is overdue.
  - Staff can't move a child to another group, pause a child, or record a cash or bank-transfer payment.
- **The admin is hard to use on a phone.**
  - It has 15 sections and no "today" screen.
  - The groups list is about 13 phone screens long.
  - **الدفعات** (groups) sits next to **المدفوعات** (payments), and most people read both as "payments".
- **The Arabic needs polish.**
  - Programme names appear in English inside Arabic pages.
  - Some labels are in English ("PARENT PORTAL", "Instructor panel").
  - Two kinds of digits are mixed.
  - Some words and numbers break across lines in tables.
  - The monthly price label in the portal can't be read (purple text on a dark box).
- **There is a chance to improve the kids' area, and it needs your decision.**
  - It teaches school maths, Arabic, English and science, not LEGO building, coding or robotics, and it isn't linked to the child's class.
  - Parents also have to add each child twice: once for classes and once for learning, with a PIN.
  - Linking it to the child's class would give parents a strong reason to choose FunAdemy.

**Decisions I need from you** (they change what we build):
1. Programme names for parents: Arabic (تحدي المكعبات) or the e² English brand names (Bricks Challenge)? Today the screens mix both.
2. After the 7 grace days, should the system pause the child automatically, or should staff confirm each pause?
3. Renewal reminders: by SMS (Authentica, costs per message), WhatsApp (you send it, the system writes the message), or both?
4. Kids' area content: keep the school subjects, or replace them with LEGO and coding activities that match each programme?
5. Should parents be allowed to pay for next month early? Today every subscription shows a "renew / pay" button, even when it's already paid.

---

## How this review was done

- **Code and database.** I tested the code at commit `7b95974` in my own local copy, with my own database and the standard seed data. All data was created through the app's own admin tools, family login and checkout:
  - The 7 seeded in-person demo groups were switched off.
  - 18 online January groups were made with **+ جدول كامل**: Sun/Tue/Thu at 17:00 and 19:00, 3 Jan to 3 Jun 2027, 8 seats, 1380 SAR plus a 570 SAR kit. Which programme sits at which time is my guess.
  - 18 online free-trial times were made with the one-tap tool, which also retired 15 in-person ones.
  - One instructor was created with 4 groups.
  - One family, "سارة العتيبي", has two children: ليان (born 2018) in Galileo Technic and فيصل (born 2020) in Bricks Challenge. Both paid through the simulated checkout with kit delivery. فيصل's kit is marked shipped with an SMSA number.
  - I added four trial bookings: WhatsApp-only, email, absent, and attended.
- **Simulation group.** To see mid-term screens, I added one "November simulation" online group with 5 past classes, attendance, one make-up request, and an overdue subscription (paid through 4 Dec). It is test data only.
- **Logins.**
  - Admin: the admin password.
  - Instructor: email and password created in **المدرّبون**.
  - Family: SMS code shown on screen in development mode. No SMS was sent.
  - Kids: a 4-digit PIN.
- **Devices.** iPhone 13 size, plus a 1366 px laptop for key screens. All third-party requests (maps, video, Google) were blocked, so videos show black.
- **Screenshots.** Names like `portal-phone.png` refer to the local screenshot folder (61 files). They are not committed to the repo.
- **Meet links.** Automatic Google Meet links per group are being built in another session. Below I only point out where a link is missing or hidden.

---

## 1. Admin panel (`/admin`)

Code: `artifacts/ye/src/app/(ar)/admin/page.tsx`, `artifacts/ye/src/components/admin/*`, APIs in `artifacts/ye/src/app/(ar)/svc/admin/*`.

### What works
- Login, the phone header with a **الأقسام** drawer, and a sidebar grouped into العمليات / التعلّم / الموقع والتقارير (`admin-menu-drawer-phone.png`, `admin-runs-desktop.png`).
- **+ جدول كامل** created all 18 online groups in one step, each with 22 weekly sessions. **مواعيد تجريبية لكل البرامج** created matching online trial times and switched off the old in-person ones.
- **الأطقم** is the best screen. It has clear statuses, an SMSA tracking box, and shipped / delivered / returned buttons with confirmations, and it fits a phone (`admin-kits-phone.png`, `admin-kits-all-phone.png`).
- **التعويض**: approving a make-up books a real class, and the parent sees the decision (`admin-makeup-phone.png`).
- Attendance buttons are big and clear (`admin-session-attendance-phone.png`).
- Empty and error states with retry buttons, CSV exports, and no JavaScript errors in any tab.

### Problems

**January operations**
- **[Blocker for January] The 18 groups can't be told apart.**
  - The timetable tool gives every group the same title, "دفعة يناير ٢٠٢٧".
  - The instructor-assignment checklist shows only that title and the English programme name, with no day or time (`admin-instructor-form-phone.png`). The chips on each instructor card look the same (`admin-instructors-phone.png`).
  - Source: `svc/admin/instructors/route.ts` (`title: r.titleAr || …`) and `components/admin/InstructorsTab.tsx`.
- **[Blocker for January] Trial follow-up isn't built for WhatsApp.**
  - Booking cards show the phone number as a plain call link, with no WhatsApp button.
  - The trial's Google Meet link is returned by the API (`appointment.meetUrl`), but `BookingsTab.tsx` never shows it, so staff can't copy and send it.
  - Parents who chose WhatsApp (no email) get no automatic reminder at all. The card only says "لا يوجد بريد — التذكير والمتابعة يدوياً" (`admin-bookings-phone.png`). `lib/trial-communications.ts` only sends to email bookings.
- **[Important] The trial reminder email shows the class time in raw UTC,** for example `2026-12-08T16:00:00.000Z` instead of "الثلاثاء ٨ ديسمبر، ٧:٠٠ م" (`lib/trial-communications.ts`, reminder description).
- **[Important — needed before 3 Feb] There is no overdue list and no pause after the grace days.**
  - No code anywhere pauses an enrollment. `lib/billing.ts` only labels subscriptions as due or due soon.
  - A group's student list doesn't show "paid until", payment state, or kit status (`admin-run-detail-phone.png`).
- **[Important] Staff can't change a child's enrollment.** There is no way to move a child to another group, pause or resume, cancel without a refund, enroll a child by hand, or record a bank-transfer or cash payment. The only action is a refund in **المدفوعات** (`PaymentsTab.tsx`).
- **[Important] There is no family view.** When a parent messages, staff have to search across 5 tabs. Nothing shows one family (by phone number) with its children, groups, payments, kits and trials together.
- **[Important] Classes can't be cancelled or moved, and time changes only half-apply.**
  - This matters for Eid (lessons move one week) and Ramadan times (≈ 8 Feb).
  - `svc/admin/sessions/route.ts` can only edit the links.
  - Changing a group's time updates the label but not its 22 class times (`svc/admin/runs/route.ts`, PATCH). The instructor would then see the old time while parents see the new one.
- **[Important] المدفوعات (payments) is too basic** (`admin-payments-phone.png`):
  - no search, filter, month totals or CSV export;
  - class fee and kit aren't shown separately;
  - refunds are all-or-nothing, so the kit-only refund rule can't be applied, and there is no reminder of the 7-day rule;
  - a refund button sits on every paid payment.
- **[Important] Make-up problems** (`svc/admin/makeup/route.ts`):
  - On a phone, the session picker cuts off the date, so staff can't see which class they're choosing (`admin-makeup-phone.png`).
  - There is no check that the chosen class still has a free seat.
  - The parent isn't notified of the decision.
- **[Important] The sibling discount is calculated by item in the cart, not by sibling** (`lib/cart.ts`, around line 178).
  - A sibling enrolled in a later checkout gets no discount. In testing, ليان paid 1950 with no discount while فيصل was already active.
  - From reading the code, the same child's second group would get the 10%.
- **[Important] You aren't alerted** to a new trial booking, a new payment, or a kit waiting to ship.
- **[Nice to have] Staff can't mark a trial as "تم التواصل" before the class.** It only changes when attendance is recorded.

**Phone usability**
- **[Important] There is no "today" home screen.** The admin opens on **الحجوزات**, and four statistics cards fill the first phone screen before any booking (`admin-bookings-phone.png`).
- **[Important] Long lists on a phone.**
  - The groups list is 25 tall cards, about 13 phone screens (`admin-runs-phone.png`). It is sorted by creation date, not by day and time, and shows the switched-off demo groups by default. With 25 per page, the 26th group is on page 2.
  - The trial-times tab is about 18 phone screens, including the retired in-person rows (`admin-slots-phone.png`).
- **[Important] On a laptop, the groups table breaks words and numbers:** "1380" becomes "138 / 0" and "نشطة" becomes "نشط / ة" (`admin-runs-desktop.png`). Cause: `.adm-bp .data-table td{overflow-wrap:anywhere}` in `app/(ar)/admin/page.css`.
- **[Important] Arabic labels in phone cards look stretched apart** ("الـفـتـرة", "الـهـاتـف", "الـسـعـر") because they inherit the monospaced number font from the cell (`admin-runs-phone.png`, `admin-run-detail-phone.png`; `page.css` `.data-table td::before`).
- **[Nice to have] Small tap targets:**
  - instructor group checkboxes are 13 px, inside a 256 px scroll box;
  - the national-ID "إدخال" link is 26×18 px;
  - phone-number links are 21 px tall.
- **[Nice to have] Errors appear as browser `alert()` pop-ups** in RunsTab, SlotsTab and MakeupTab.

**Arabic and online-only wording**
- **[Important] "الدفعات" (groups) sits next to "المدفوعات" (payments).** The groups heading "الدفعات الشهرية" reads like "monthly payments". Suggest **المجموعات**.
- **[Important] The new-group form still assumes in-person classes** (`admin-run-create-phone.png`, `RunsTab.tsx` `useState('in_person')`):
  - it defaults to **حضوري** and 12 seats;
  - it shows a location field with a school as the example;
  - the meeting-link example is a zoom.us link.
  - The group edit form also shows **الموقع** for online groups (`admin-run-edit-phone.png`).
- **[Important] The live trial section in المدرّبون says "البرامج الحضورية المعتادة لا تتأثر"** (`components/instructor/LiveSessions.tsx`).
- **[Important] المواعيد never says it is for free trials.** Its heading says "قم بجدولة الجلسات لتظهر في صفحة التسجيل", but these times are for the trial booking page, not class sessions (`SlotsTab.tsx`).
- **[Nice to have] The trial attendance option "بانتظار التسجيل" reads as "waiting for enrollment".** Use "لم يُسجَّل الحضور بعد".
- **[Nice to have] English and mixed formats:**
  - English text: "Mission Control" on the login screen, the "Instructor panel" button, "LOADING...", and "SAR" next to "ر.س".
  - The monthly report shows English group titles when they exist (`svc/admin/report` prefers `titleEn`).
  - Digits switch between ٠١٢ and 012 from tab to tab.
- **[Nice to have] Statistics are misleading or too technical** (`admin-kpis-phone.png`):
  - "الإيراد الشهري" is the monthly value of active subscriptions (4,140 in testing), not money collected (5,280 including kits).
  - The SMS card shows technical IP-address text.

**Consistency and duplicates**
- **[Important] There are two separate trial systems:**
  - **الحجوزات / المواعيد** for the public booking page;
  - "الحصص التجريبية المباشرة" (Windmill live-lab rooms), under **المدرّبون** and in the instructor's **الحصص المباشرة**.
- **[Nice to have] Technical tabs sit next to daily tools.** **نيلك** (shows environment-variable names), **المحتوى**, **المدونة** and **الوطن** belong in a "إعدادات" group (`admin-nelc-phone.png`).

### Top 3 recommendations
1. **Add an "اليوم" home screen** for your phone. It would show:
   - today's classes, each with its link, instructor, and whether attendance is done;
   - today's trials, with a WhatsApp button that sends the time and Meet link in Arabic;
   - kits still to ship before 3 Jan;
   - overdue renewals;
   - pending make-ups.
2. **Name every group by programme, day and time** everywhere (for example "تحدي المكعبات · الأحد ٥:٠٠ م"), and show the groups as a weekly timetable (Sun/Tue/Thu × 17:00/19:00) instead of a long list.
3. **Add a family profile and enrollment actions.** Search by phone; move a child to another group, pause, or record a manual payment; and keep an overdue list that pauses automatically after 7 days.

---

## 2. Instructor panel (`/instructor`)

Code: `artifacts/ye/src/components/instructor/*`, API `artifacts/ye/src/app/(ar)/svc/instructor/*`.

### What works
- A clean login with personal accounts. Editing an instructor signs them out everywhere.
- An overview with numbers, and a schedule grouped by day (`instructor-overview-phone.png`, `instructor-schedule-phone.png`).
- Private preparation notes that protect against overwriting.
- One-tap attendance with a clear saved state (`instructor-attendance-phone.png`). Make-up children are labelled "تعويض".
- The admin gets a read-only preview, and there is an English version.

### Problems
- **[Blocker for January] There is no class link anywhere.** The dashboard API doesn't send the group's meeting link (`svc/instructor/dashboard/route.ts`), so even a group that has a Meet link shows no join button (`instructor-overview-phone.png`). The automatic Meet links being built now must show up here.
- **[Blocker for January] There is no "today's class" flow.**
  - Today's class (6 Dec, 17:00 in testing) is just one row in a list.
  - Attendance is a separate dropdown listing every class from the first one: 19 options for one group in testing (`instructor-attendance-phone.png`, `AttendanceEditor.tsx`). It is easy to mark the wrong date.
- **[Blocker for January] Every group card reads "دفعة يناير ٢٠٢٧" plus an English programme name** ("Bricks Challenge"). The instructor sees identical cards (`instructor-roster-phone.png`).
- **[Important] Every online group says "المكان: لم يُحدد المكان"** (`InstructorViews.tsx` Roster; `strings.ts` `noLocation`).
- **[Important] Programme names are in English in the Arabic panel** (`program: run.program.nameEn` in the dashboard API).
- **[Important] The instructor can't see student status:** whether a child's kit has arrived, or whether a child is overdue or paused.
- **[Important] The instructor can't record skills or badges.** Only the admin can, so parents' skill map stays at "قادمة" (`svc/instructor` has no progress route; `admin-progress-phone.png`).
- **[Important] Finished classes stay "مجدولة" (scheduled).** Nothing marks a class as completed.
- **[Important] Changing a group's time doesn't move its class times** (see Admin), so this panel would show the old time.
- **[Nice to have] The bottom bar takes too much space.** It has 8 items in two rows and uses about 190 px of the phone screen.
  - "مختبر Windmill" and "المكتبة" cover only one model (BC.013).
  - "INSTRUCTOR DESK" and "Asia/Riyadh" are shown as plain text.
  - The student table labels enrolment status as "الدور".
- **[Nice to have] There is no lesson plan per class** (which lesson or model is this week). Notes are free text only.

### Top 3 recommendations
1. **Add a "حصتك القادمة" card** showing the group name with day and time, a countdown, a big **ادخل الحصة** (Meet) button, and **سجّل الحضور** opened on today's class.
2. **Make the student list more useful:** show whether each kit has arrived, paid or paused status, and visiting make-up children, with Arabic programme names.
3. **Add an "after class" step:** finish attendance, tick 1–2 skills, and write a short note to parents in one place.

---

## 3. Parent portal (`/portal`)

Code: `artifacts/ye/src/app/(ar)/portal/*`, `artifacts/ye/src/components/portal/*`, `artifacts/ye/src/lib/portal-sessions.ts`.

### What works
- The renewal banner has a pay button, and there is a child switcher.
- When a group has a link, the next-class card shows "اليوم" and a join button (`portal-next-class-phone.png`).
- Attendance history has a one-tap make-up request and shows its status.
- Kit status shows the SMSA number.
- Payment history has receipts. The receipt shows the class fee, the kit, and the VAT note.
- There is an English version, and a temporary database problem shows a friendly retry message.

### Problems
- **[Blocker for January] Every online class, trial and make-up says it is in person.**
  - The text reads "📍 الرياض — حضوري. تواصل معنا لتأكيد المقر الدقيق قبل الحضور · خريطة الرياض (ليست موقع المقر)" (`portal-phone.png`, `portal-en-phone.png`).
  - Cause: `components/portal/PortalView.tsx` shows `ClassroomLocation` on every session and always on trials (`a.kind === 'trial' && <ClassroomLocation …/>`), and `lib/classroom-location.ts` treats an empty location as "in person, Riyadh".
- **[Blocker for January] The upcoming-classes list breaks on a phone.**
  - When a row has a join button, the text column shrinks to one word per line ("Brick / s / Chall / enge"). Each row becomes about 500 px tall, and the page grows to about 10 phone screens (`portal-child2-phone.png`).
  - Once every January class has a Meet link, every family will see this.
- **[Blocker for January] A missing link has no explanation.** When a group has no link yet (ليان's Galileo group), the next-class card just has no button. It should tell parents when and where the link will appear (`portal-phone.png`).
- **[Important] The monthly price can't be read** (purple text on a dark navy box). Cause: the homepage's global `.price` style (`app/globals.css`, around lines 361 and 462) also applies to `.ptl-enr .price` (`app/(ar)/portal/page.css`, line 69).
- **[Important] Programme names are mixed.** Most of the page shows English names ("Galileo Technic", from `progName` returning `nameEn`), while kits and receipts use Arabic ("غاليليو تكنيك"). The same programme appears both ways on one page.
- **[Important] The "تجديد / دفع" button appears on every subscription,** even ones paid until 3 Feb, so a parent may pay twice. Two subscriptions for the same child look identical, because neither shows the group, day or time (`portal-child2-phone.png`).
- **[Important] The renewal banner doesn't say when classes pause** (the grace deadline) and doesn't show the amount.
- **[Important] Kit status is hard to find.** It is buried near the bottom inside المدفوعات, the tracking number isn't a link to SMSA, and there is no expected delivery date before 3 Jan.
- **[Important] The page is very long:** about 6–10 phone screens per child.
  - The first screen is only the title and the banner.
  - The learning card ("ملفات التعلّم منفصلة عن تسجيل الدورات…") sits above the next class.
- **[Nice to have] Polish:**
  - "PARENT PORTAL" is in English.
  - Time and date formats are mixed (19:00, ١٩:٠٠, 8/12/2026).
  - Trials are listed by family phone, so one child's trial shows under every child.
- **[Nice to have] Make-up decisions appear only in the portal.** Parents get no SMS or WhatsApp.

### Top 3 recommendations
1. **Fix the four quick bugs:** online wording, the list layout, the price label, and Arabic programme names. Each is small, and together they fix most of what parents see.
2. **Put a "الحصة القادمة" card at the top** with:
   - the day and time;
   - the join button, or "الرابط يظهر هنا قبل الحصة بـ ١٥ دقيقة";
   - a kit tracker (being prepared → shipped → delivered) with an SMSA link;
   - payment status with the grace date.
3. **Label every subscription with its group, day and time.** Show the renew button only when payment is due, or label it clearly as paying early ("ادفع الشهر القادم مقدماً").

---

## 4. Family account (`/account`)

Code: `artifacts/ye/src/app/(ar)/account/*`, `artifacts/ye/src/components/account/AccountFlow.tsx`.

### What works
- The SMS-code login accepts Arabic-keyboard digits, and a new family is asked for their name only once.
- Parents can add, edit and remove children, with an optional national ID and a clear hint (`account-phone.png`, `account-login-phone.png`, `account-code-phone.png`).

### Problems
- **[Important] After login there is nowhere to go.**
  - The page shows only the list of children, with no buttons to the portal, to enroll, or to the kids' area.
  - `?next=/learn` is ignored: `AccountFlow.tsx` only honours `/enroll`. So the login links from `/learn` and `/portal` land parents here and leave them.
- **[Important] There are two family pages:** **حساب العائلة** and **بوابة أولياء الأمور**. Parents won't know which one to open.
- **[Important] Parents can't edit their details.** There is nowhere to change the delivery address (it is only captured at checkout), email, or contact preference.
- **[Important] Each child is entered twice:** here for classes, and again in `/learn` as a learning profile with its own national ID and PIN.
- **[Nice to have] Polish:**
  - The phone number shows as "966551234567+" (the plus sign is on the wrong side).
  - "FAMILY ACCOUNT" is in English.
  - The age line "٢٠٢٠ · ٦ سنوات تقريباً" mixes digit styles.
  - **حذف** (delete) sits next to **تعديل** (edit), protected only by a browser confirm.

### Top 3 recommendations
1. **Merge the account and the portal into one "حسابي" home** that shows children (each with group, next class and kit), payments and address. The portal becomes its detail page.
2. **After login, always return parents to where they came from** (portal, learning, or enrollment).
3. **Use one child record for both classes and learning,** with the PIN set on that same child.

---

## 5. Kids' learning area (`/learn`, PIN login)

Code: `artifacts/ye/src/app/(ar)/learn/*`, `artifacts/ye/src/components/learning/*`, `artifacts/ye/src/lib/kid-auth.ts`.

### What works
- Profile picker with avatars, PIN entry, XP and streak counters, and a parent gate to leave child mode (`learn-profiles-phone.png`, `learn-pin-phone.png`, `learn-parent-gate-phone.png`).
- A daily time limit, subject → unit → lesson navigation with locked units, and an English toggle.
- Only families with an active enrollment can enter.

### Problems
- **[Important] The content doesn't match the academy.**
  - The subjects are الرياضيات, اللغة العربية, العلوم and اللغة الإنجليزية: 72 lessons such as "جداول الضرب".
  - Nothing covers LEGO building, engineering, coding or robotics, and nothing is linked to the child's programme (`learn-kid-home-phone.png`, `learn-subject-phone.png`, `admin-curriculum-phone.png`).
  - This needs your decision.
- **[Important] The lesson page shows internal status text to the child:** "النص الإنجليزي: جاهز · الفيديو الإنجليزي: لغة الفيديو الأصلي غير محددة" (`learn-lesson-phone.png`).
- **[Important] The kid's home page has no "حصتك القادمة" with the Meet link.** For online classes, a child on the family tablet would naturally look here.
- **[Important] National IDs are shown in full.** The learning profile has a second national ID shown in full on the card (`LearnChildrenClient.tsx`, NationalIdRow). The admin student list also shows full IDs. The earlier plan was to mask them.
- **[Nice to have] Branding and polish:**
  - There is no FunAdemy logo or mascot in the kids' area.
  - The "English" link is almost invisible on the navy bar.
  - The area is called "مكتبة الأنشطة" in Arabic but "Resource library" in the English portal.
  - Level names (المستكشفون، الصانعون…) don't match programme names.
- **[Nice to have] XP and badges here are separate** from the badges in the portal's "رف الأوسمة".

### Top 3 recommendations
1. **Remove the internal status text and add a next-class card** with the join button.
2. **Decide what the kids' area should teach.** For example: a LEGO and coding companion for each programme, like the Windmill build lab that already exists, instead of school subjects.
3. **Use one child and one PIN,** set by the parent in the account, and mask national IDs everywhere.

---

## Across all panels

- **Brand look.** There are five different styles:
  - the admin: sand and purple "blueprint";
  - the admin login: dark "Mission Control";
  - the instructor panel: its own style;
  - the portal and account: the public site's header and footer;
  - the kids' area: navy and blue, with no logo.

  The kite logo is consistent wherever it appears. One shared panel style would make FunAdemy feel like one product.
- **Duplicates:**
  - two attendance screens (admin and instructor);
  - three places that manage children (account, learning, and the portal switcher);
  - two trial systems;
  - two badge systems;
  - two family pages.
- **Health.** I saw no JavaScript errors on any panel and no sideways scrolling on any phone page. The only "errors" were the expected sign-in checks before login. Tests and the build were not run; that was outside this review's scope.

---

## Proposed build order

Days are rough estimates of AI-assisted work, including testing on a phone.

**Batch 1 — Ready for 3 January (about 4 days)**
- **Online wording everywhere:**
  - portal classes, trials and make-ups say "أونلاين عبر Google Meet" (Arabic and English);
  - the instructor panel shows "رابط الحصة" instead of المكان;
  - fix the live-trial text;
  - the new-group form defaults to online with 8 seats and no location.
- **Class links,** coordinated with the Meet-links session:
  - an instructor "حصتك القادمة" card with Join and attendance opened on today's class;
  - in the portal, "the link will appear here" when no link exists yet;
  - in الحجوزات, show the trial's Meet link and a WhatsApp button that sends a prefilled Arabic message with the date, time and link.
- **Group names with day and time** everywhere groups are listed or picked: instructor assignment, instructor panel, portal subscriptions, make-up picker.
- **Phone layout fixes:**
  - the portal upcoming-classes list;
  - the portal price label;
  - word-breaking in admin tables and the stretched Arabic labels;
  - Arabic programme names in the portal and instructor panel.
- **Trial reminder email** shows Riyadh time in Arabic.

**Batch 2 — First renewals, before 3 February (about 5 days)**
- An overdue list in admin with days overdue and a WhatsApp reminder button.
- Automatic pause after 7 grace days (per your decision), visible to parents and instructors.
- Renewal reminders by SMS or WhatsApp 7, 3 and 0 days before; the portal banner shows the pause date and the amount.
- A family profile in admin (search by phone).
- Admin enrollment actions: move group, pause/resume, cancel without refund, and record a manual payment.
- Group student lists show "paid until" and kit status.
- Payments: filters, month totals, CSV export, class fee vs kit, kit-only refund, and a 7-day rule hint.
- Fix the sibling discount so it is per family, not per cart item.
- Portal: show the renew button only when due, or label it as paying early.

**Batch 3 — Run it from your phone (about 4 days)**
- An "اليوم" home screen in admin: today's classes and trials, kits to ship, overdue renewals, and pending make-ups.
- Alerts to you for a new booking, a new payment, or a kit to ship.
- Rename **الدفعات** to **المجموعات**.
- Show groups as a weekly timetable and hide switched-off groups.
- Make **المواعيد** say clearly that it is for free trials, and hide the retired rows.
- Move نيلك, المحتوى, المدونة and الوطن into "إعدادات".
- Class management: cancel or move a single class (Eid), and a "Ramadan times" change that really moves the class times.
- Make-ups: readable on a phone, check free seats, notify the parent.
- Kits: sort by the 3 Jan deadline, link to SMSA tracking, export to CSV for SMSA, and tell the instructor when a kit hasn't arrived.

**Batch 4 — Parents and kids love it (about 5 days)**
- Merge account and portal into one "حسابي" home with a "الحصة القادمة" card and a kit tracker; return parents to where they came from after login.
- Use one child record for classes and learning, with one PIN and masked national IDs.
- Kids' home: a next-class card, remove internal lesson text, add the logo and mascot; then change the content to whatever you choose in decision 4.
- Instructor "after class" step: attendance, skills and a note to parents. Parents then see real progress, and classes are marked completed automatically.
- Arabic polish: one style of digits, no English labels, fix the phone number display.

**Later (already planned):** separate staff logins for the admin.

---

## Screenshots taken (local folder, not committed)

Admin:
- `admin-login-phone`, `admin-bookings-phone`, `admin-bookings-desktop`, `admin-menu-drawer-phone`
- `admin-runs-phone`, `admin-runs-desktop`, `admin-run-detail-phone`, `admin-run-edit-phone`, `admin-run-create-phone`, `admin-timetable-builder-phone`, `admin-session-attendance-phone`
- `admin-makeup-phone`, `admin-payments-phone`, `admin-payments-desktop`, `admin-kits-phone`, `admin-kits-all-phone`, `admin-kits-desktop`
- `admin-instructors-phone`, `admin-instructors-desktop`, `admin-instructor-form-phone`, `admin-instructor-preview-phone`
- `admin-progress-phone`, `admin-curriculum-phone`, `admin-nelc-phone`, `admin-content-phone`, `admin-kpis-phone`, `admin-kpis-desktop`
- `admin-slots-phone`, `admin-trial-times-builder-phone`, `admin-blog-phone`, `admin-bricks-phone`, `admin-support-phone`

Instructor:
- `instructor-login-phone`, `instructor-overview-phone`, `instructor-overview-desktop`
- `instructor-schedule-phone`, `instructor-schedule-desktop`, `instructor-roster-phone`, `instructor-roster-desktop`
- `instructor-attendance-phone`, `instructor-notes-phone`, `instructor-resources-phone`, `instructor-live-phone`, `instructor-settings-phone`

Parent portal and account:
- `portal-phone`, `portal-top-phone`, `portal-child2-phone`, `portal-next-class-phone`, `portal-en-phone`, `portal-desktop`, `portal-logged-out-phone`
- `account-phone`, `account-login-phone`, `account-code-phone`

Kids:
- `learn-profiles-phone`, `learn-pin-phone`, `learn-kid-home-phone`, `learn-subject-phone`, `learn-lesson-phone`, `learn-parent-gate-phone`, `learn-logged-out-phone`
