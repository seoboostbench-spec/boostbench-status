# BoostBench status

A down alarm for the BoostBench app and the SEO BoostBench website.

One machine at GitHub checks three public addresses every 5 minutes (see `check.sh`):

- the BoostBench app's health check
- the BoostBench app's demo store page
- the seoboostbench.com home page

Each gets 3 tries. When one fails, three more machines look right away, and an issue is opened here.
GitHub emails it to everyone watching this repository:

- **DOWN: ...**: no machine gets an answer. The app or the server is down.
- **PARTLY: ...**: some machines get an answer and others don't. Usually a connection problem at the
  hosting company or on the way to it, not a crash.

The issue lists what each machine saw. It is closed when every machine gets an answer again.
GitHub picks the machines, so they are often, but not always, in different places.

A machine that can't connect also runs connection tests for the hosting company (`trace.sh`: nc and mtr).
They are kept for 30 days as `trace-...` files on that run's page. To try them: **Run workflow** → `connection`.

To get the emails: on this repository choose **Watch → All Activity**.

To test the alarm: **Actions → Down alarm → Run workflow** and choose a test. It closes itself.

Tests: `node --test`

This repository holds no app code and no secrets.
