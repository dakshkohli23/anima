<div align="center">

<img src="docs/banner.svg" alt="AniPulse, a private invite-only anime library" width="100%">

![JavaScript](https://img.shields.io/badge/JavaScript-895efa?style=for-the-badge&logo=javascript&logoColor=white) ![Firebase](https://img.shields.io/badge/Firebase-5a3fc0?style=for-the-badge&logo=firebase&logoColor=white) ![No build step](https://img.shields.io/badge/No_build_step-64cacc?style=for-the-badge) ![Invite only](https://img.shields.io/badge/Invite_only-17112f?style=for-the-badge)

[Features](#features) | [How it works](#how-it-works) | [Setup](#setup) | [Admin guide](#admin-guide) | [Security](#security-notes)

</div>

## Features

<table>
<tr>
<td width="50%" valign="top">

### 🎬 Watch
- Server and Sub/Dub switching
- Theater, focus and ambient modes
- Auto-next and resume position
- Season links

</td>
<td width="50%" valign="top">

### 🔎 Discover
- Browse by type, genre or A–Z
- Instant search with `Ctrl K` or `/`
- Top 100 anime and characters
- Airing schedule and Editor’s Pick

</td>
</tr>
<tr>
<td valign="top">

### 💬 Community
- Comments per episode, with spoiler tags
- Three-level reactions and view counts
- Anime requests with status
- Watchlist and history, saved in the browser

</td>
<td valign="top">

### 🛠️ Admin
- Add titles from AniList
- Manage episodes and the hero slider
- Approve or remove members
- Handle requests and player settings

</td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
    U([Member]) --> S[Static site]
    S --> A[Firebase Auth]
    S --> D[(Cloud Firestore)]
    S --> P[Video players]
    S --> X[AniList and other APIs]
    R{{Firestore rules}} -. guard .-> D
```

Every signed-in page passes the same access check:

```mermaid
flowchart LR
    L[Sign in] --> Q{Admin?}
    Q -- Yes --> O[Open library]
    Q -- No --> M{Approved member?}
    M -- Yes --> O
    M -- No --> B[Access blocked]
```

## Tech stack

| Area | Used |
|---|---|
| Front end | HTML, CSS, ES modules |
| Auth and data | Firebase 13.4.0 (loaded from gstatic) |
| Video | Plyr and hls.js for direct `.m3u8`, `.mp4` and `.webm` links; iframe embeds |
| Icons | Lucide |
| Metadata | AniList, ani.zip and Jikan |
| Weather | Open-Meteo |

## Project structure

<details>
<summary>Show the file tree</summary>

```
├── index.html          Sign-in
├── home.html           Home
├── browse.html         Search, type, genre and A–Z
├── anime.html          Title details
├── watch.html          Player
├── character.html      Character profile
├── admin.html          Admin panel
├── *.html              Watchlist, history, requests, top lists, Editor's Pick, 404
├── css/                Page styles and vendored Plyr and Lucide
├── js/
│   ├── config.js       Firebase web config
│   ├── common.js       Auth gate, helpers, library cache
│   ├── layout.js       Header, footer, search
│   └── *.js            Page modules; vendored players in vendor/
└── firebase/
    └── firestore.rules Access rules
```

</details>

## Setup

### 1. Firebase
1. Create a Firebase project and add a web app.
2. Put its config in `js/config.js`.
3. Under **Authentication**, enable the **Email/Password** provider.
4. Create a **Firestore** database.
5. Publish the contents of `firebase/firestore.rules` in **Firestore → Rules**.
6. Add your hosting domain under **Authentication → Settings → Authorized domains**.

### 2. First admin
1. Create your user in **Authentication → Users** and copy its UID.
2. In Firestore, create the document `admins/<your-UID>`. Its contents don't matter.
3. Sign in and open `/admin`.

### 3. Run locally
ES modules don't work from `file://`, and internal links have no `.html` extension, so use a server that supports clean URLs:

```bash
git clone https://github.com/dakshkohli23/anima.git
cd anima
npx serve .
```

### 4. Deploy
Upload the files to a static host that serves `/home` as `home.html`, such as GitHub Pages. There is nothing to build.

## Admin guide

**Members.** Approve an email under **Members**. Entering a password also creates the login, which requires sign-up to be enabled in Firebase. Removing a member revokes library access but does not delete the Auth account.

**Player settings.** Base URLs for Server 1, Server 2 and the optional ZokoAnime player are entered under **Settings** and stored in Firestore, not in the code.

**Episodes.** In the title form, use one episode per line:

```
number | title | server1 ID | server2 ID | image URL | video URL
```

Only the number is required. URLs must start with `https://`.

## Data model

<details>
<summary>Show Firestore collections and permissions</summary>

| Path | Contents | Read | Write |
|---|---|---|---|
| `anime/{slug}` | Titles and episodes | Members | Admin |
| `members/{email}` | Approval status | Own record, admin | Admin |
| `admins/{uid}` | Admin marker | Own record | Console only |
| `config/{doc}` | `site` settings, `hero` slider | Members | Admin |
| `views/{slug}` | View count | Members | Members (+1 only), admin delete |
| `requests/{id}` | Anime requests | Owner, admin | Members create, admin manages |
| `comments/{id}` | Episode comments | Members | Members create; author or admin deletes |
| `ratings/{slug__uid}` | Reactions | Members | Own reaction only |

</details>

## Security notes

- The Firebase web config is public by design. Access is enforced by Firestore rules.
- The rules check the email address but not whether it is verified. If sign-up is enabled, create each member's login at the time you approve them, so nobody else can register that address first.
- Cooldowns on comments and requests are enforced only in the browser.

## Content

This repository holds the site code, not video files. Only add sources that you have the right to stream.

## Third-party licences

[Plyr](js/vendor/plyr.min.js) is MIT ([licence](css/vendor/plyr/LICENSE.txt)), hls.js is Apache 2.0 ([licence](js/vendor/hls.LICENSE.txt)) and Lucide is ISC ([licence](css/vendor/lucide/LICENSE.txt)).
