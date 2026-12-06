# Website uptime alerts

## Already set up for you (GitHub, Dec 2026)

A free check now runs **every 10 minutes from GitHub**
(`.github/workflows/uptime.yml`). It opens https://funademy.io/svc/status,
which also keeps the background jobs running. If the site does not answer
after 3 tries, it opens **one issue** in the GitHub repository titled
«🔴 funademy.io is down» that mentions you, so GitHub **emails you** and the
GitHub app notifies your phone. When the site is back, the issue closes itself.

Nothing to do. Optional: install the GitHub app on your phone and turn on
notifications, so you see an alert even faster than email.

## Optional: UptimeRobot (5-minute checks, SMS alerts)

The steps below add a second, faster monitor if you ever want one.

This guide sets up a free service that checks the FunAdemy website every
5 minutes and tells you on your phone if it stops working.

It takes about 10 minutes. You can do it all on your phone.

## Why this matters

The check does two jobs:

1. **It warns you** when the website or its database stops working, so you
   hear about it before families do.
2. **It keeps the website's background work running.** When nobody visits the
   site for a while, our hosting puts it to sleep. While it sleeps, some work
   waits: seats held by unpaid checkouts are not released, trial-class
   reminders are not sent, learning records are not sent to NELC. Each check
   wakes the site and lets this work run.

So keep the monitor switched on all the time, even when everything is fine.

## The address to check

```
https://funademy.io/svc/status
```

If you open it in your phone's browser you will see something like:

```
{"ok":true,"db":true,"time":"2027-01-03T14:05:00.000Z"}
```

- `"ok":true` means the website is working.
- `"db":true` means the database (where bookings and payments are saved) is
  working.
- `time` is in UTC, which is 3 hours behind Saudi time.

Do not use `funademy.io/healthz`. That address does not work from outside.

## Set it up (one time)

### 1. Create a free account

1. Install the **UptimeRobot** app from the App Store (iPhone) or Google Play
   (Android).
2. Open it and tap **Sign up**. Use the email address where you want alerts,
   for example your FunAdemy email.
3. Open the confirmation email UptimeRobot sends you and tap the link.
4. Choose the **Free** plan if it asks.

### 2. Add the monitor

1. In the app, tap **+** (Add monitor).
2. **Monitor type:** choose **HTTP(s)** (it may be called "Website").
3. **URL:** type `https://funademy.io/svc/status`
4. **Friendly name:** type `FunAdemy website`
5. **Monitoring interval:** choose **5 minutes**.
6. **Alert contacts / Notify:** turn on **both** your **email** and the
   **mobile app (push notifications)**.
7. Tap **Save** (or **Create monitor**).

### 3. Allow notifications

When the app asks "Allow notifications?", tap **Allow**. If you missed it:

- **iPhone:** Settings → Notifications → UptimeRobot → Allow Notifications.
- **Android:** Settings → Apps → UptimeRobot → Notifications → On.

### 4. Check it works

After about 5 minutes the monitor should show **Up** in green. If it shows
**Down** right away, check the address has no typing mistakes.

## When you get an alert

### "Monitor is DOWN"

The website did not answer, or it answered that its database is not working.
While it is down, families may not be able to book a trial, enroll, pay, or
join a class.

What to do:

1. **Wait 10 minutes.** Short problems fix themselves, for example while a new
   version of the site is being published. If you get an **"UP"** message
   within 10 minutes, you do not need to do anything.
2. **Open the website** (`https://funademy.io`) on your phone.
   - It does not open at all → the hosting has a problem.
   - It opens, but bookings or the account page show errors → probably the
     database.
3. **Open the status address** (`https://funademy.io/svc/status`).
   - It shows `"db":false` → the database is not working.
   - It does not load → the whole site is down.
4. **Check Replit.** Open the FunAdemy app in Replit and look at the
   published app (Deployments): is it running, and are there red errors in
   the logs? If the problem started right after you published a change, go
   back to the last version that worked (use Replit's rollback or deployment
   history if it offers one), then tell your developer.
5. **Still down after 30 minutes?** Contact your developer. Send them:
   - the time of the alert,
   - what you saw in steps 2 and 3 (a screenshot is best).
6. **If a class or payments are affected,** send families a short WhatsApp
   message so they know you are fixing it.

### "Monitor is UP"

The website is working again. Nothing to do. If a family tried to pay while
it was down, check in the admin page that their payment and seat look right.

## Good to know

- **Free plan:** checks every 5 minutes, alerts by email and phone app. You do
  not need to pay. If UptimeRobot ever stops being free, any similar uptime
  service works the same way: give it the same address and a 5-minute check.
- **One monitor is enough.** You do not need to add more than one for this
  address.
- **Do not pause the monitor**, even on holidays. It keeps background work
  running (see "Why this matters").
- **Nothing private is shown.** The status address only says whether the site
  and database work. It shows no family names, phone numbers or payments.
