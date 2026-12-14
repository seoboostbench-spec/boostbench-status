# BoostBench status

A down alarm for the BoostBench app and the SEO BoostBench website.

Every 5 minutes GitHub checks three public addresses (see `check.sh`):

- the BoostBench app's health check
- the BoostBench app's demo store page
- the seoboostbench.com home page

Each gets 3 tries. When one does not answer, an issue titled "DOWN: ..." is opened here and
GitHub emails it to everyone watching this repository. When everything answers again, the issue is
closed with a "back up" comment.

To get the emails: on this repository choose **Watch → All Activity**.

To test the alarm: **Actions → Down alarm → Run workflow**, tick "Send a test alarm". The next
normal run closes the test issue.

This repository holds no app code and no secrets.
