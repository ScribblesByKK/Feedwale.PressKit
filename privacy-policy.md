---
permalink: /privacy-policy
title: Feedwale Privacy Policy
---

# Feedwale Privacy Policy

_Last updated: November 29, 2026_

Feedwale is a free RSS reader for Windows 11, published by Kwisatz Haderach ("we"). This policy explains what
data Feedwale handles and where it goes.

**In short: Feedwale does not collect, sell, or share your personal data. We run no servers for it, and it
contains no analytics, advertising, or tracking. What you read stays on your PC, except when you choose to sync
with a feed service.**

## Data stored on your PC

Feedwale keeps the following in its own app data folder on your PC. We never receive any of it.

- **Your subscriptions and articles**: feeds, folders, articles, read and starred status, and a search index.
- **Settings**: your preferences, window layout, and theme choices.
- **Account passwords and tokens** for sync services. These are kept in the Windows Credential Locker,
  never in plain files.
- **Logs**: diagnostic log files kept for up to seven days. They stay on your PC and are never uploaded.
  You can choose to share them with us yourself when reporting a problem.
- **Downloaded AI models**, if you turn on summaries with Foundry Local.

Uninstalling Feedwale removes all of this, except passwords in the Credential Locker, which you can delete
from Windows Credential Manager.

## Network connections

Feedwale connects to the internet only to do what you ask of it:

- **Feeds and websites.** It downloads the feeds you subscribe to, the full article from each article's web
  page (for the reader view), and feed icons and images. These requests go straight to the websites
  involved, which see your IP address and a generic user agent (`Feedwale (RSS Reader; Windows)`), as with
  any web request. Their own privacy policies apply. Embedded YouTube videos use `youtube-nocookie.com`.
- **Sync services.** If you add a Feedbin, FreshRSS, Miniflux, Inoreader, NewsBlur, BazQux Reader, or The Old
  Reader account, Feedwale sends your sign-in details to that service and syncs your subscriptions and
  read/starred status with it. That service's privacy policy applies to what it stores. The "On My PC" account
  uses no sync service.
- **AI models.** If you choose to download a model for Foundry Local, it downloads from Microsoft's model
  catalog.

## On-device AI summaries

Article summaries run entirely on your PC, with Phi Silica (Windows AI APIs) or Foundry Local. Article text is
never sent to a cloud AI service, and is not used to train any model.

## Microsoft Store and Windows

If you installed Feedwale from the Microsoft Store, Microsoft may collect diagnostic data (such as crash
reports) according to your Windows diagnostic settings and the
[Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement). We may see aggregate,
anonymous reports from it in the Store's developer dashboard.

## Children

Feedwale does not knowingly collect any data from anyone, including children under 13.

## Changes

If this policy changes, we'll update it here and change the date at the top. The full history is in this
repository's commit log.

## Contact

Questions about privacy? Open an issue at
[github.com/ScribblesByKK/Feedwale.PressKit/issues](https://github.com/ScribblesByKK/Feedwale.PressKit/issues).
