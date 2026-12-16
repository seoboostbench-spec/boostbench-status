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

A machine that gets no answer at all is left out when at least two others reach everything: the hosting
company blocks some of GitHub's shared addresses for their bad reputation, which shoppers don't notice.

The issue lists what each machine saw. It is closed when every machine gets an answer again.
GitHub picks the machines, so they are often, but not always, in different places.

To get the emails: on this repository choose **Watch → All Activity**.

To test the alarm: **Actions → Down alarm → Run workflow** and choose a test. It closes itself.

Tests: `node --test`

This repository holds no app code and no secrets.
