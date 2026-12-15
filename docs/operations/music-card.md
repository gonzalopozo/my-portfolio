# Show Spotify playback on the portfolio with Pano

Pano reads playback on your device and sends the song and artist to the portfolio.
Use it with the native Spotify apps on Windows and Android, including Spotify Free.
The card shows the latest track Pano reports. When live playback expires, it keeps
that song under **Last played**, even if you listened for only a few seconds. Pano
waits briefly for metadata, so some quick skips and pauses never reach the site.
[Pano Scrobbler](https://kawaiidango.github.io/pano-scrobbler/)

## Set up the portfolio once

1. Apply the music migration through the project's release workflow. The app uses
   the existing Turso database.
2. Run this command twice to generate a different token for each device.

    ```sh
    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
    ```

3. In the Vercel project's **Settings → Environment Variables**, set the tokens
   as `PANO_WINDOWS_TOKEN` and `PANO_ANDROID_TOKEN` for Production. Leave out the
   token for any device you do not use.
4. Create an Upstash Redis database on its free plan. Set
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as server-side Vercel
   variables. The app uses the `portfolio:music:v1:production` channel. For protected
   Preview acceptance, use synthetic Pano tokens, the synthetic Turso database, and
   a separate Redis credential scoped to `portfolio:music:v1:preview`.
   [Upstash setup](https://upstash.com/docs/redis/quickstarts/vercel-functions-app-router)
   · [Upstash ACL tokens](https://upstash.com/docs/redis/features/restapi#rest-token-for-acl-users)
5. Enable Fluid compute if it is off and deploy. The socket reconnects at the end of
   Vercel's request lifetime. During a socket outage the open card refreshes from
   Turso over HTTP. [Vercel WebSockets](https://vercel.com/docs/functions/websockets)

Use the same production API URL on both devices.

```text
https://www.gonzalopozo.dev/api/music/pano/
```

Pano appends the `1/…` paths. As you connect a device, use its own token. Leave
both Pano tokens blank in an environment to disable its music card.

## Windows desktop

1. Open PowerShell and install Pano.

    ```powershell
    winget install -e --id kawaiiDango.pano-scrobbler
    ```

    You can also use the Windows installer on the official releases page.
    [Pano downloads](https://kawaiidango.github.io/pano-scrobbler/)

2. Open Pano and go to **Configure → Services**. Add a **ListenBrainz-like
   instance**. Paste the portfolio API URL and the Windows token into
   **Authentication token**. Save the connection. This option sends to the
   portfolio directly using the ListenBrainz protocol.
   [Custom service setup](https://docs.tapedeck.cc/tutorials/connect-a-player/)
3. Enable **Spotify** under **Choose apps**. Enable **Scrobble music** and
   **Submit now playing**. Turn off **Scrobble Spotify playing on other devices**
   to avoid also reporting playback captured by Android. Leave Pano running in
   the tray. [Pano release notes](https://github.com/kawaiiDango/pano-scrobbler/releases)
4. Play a song in the Windows Spotify app and leave the portfolio open. Skip to
   another song and check that the title and artist change on the open page.

## Android

1. Install the non-Play Store build through one of the distribution options on
   Pano's official downloads page. [Pano downloads](https://kawaiidango.github.io/pano-scrobbler/)
2. Open Pano and grant **notification access** when prompted so it can observe
   Spotify playback. If Android blocks the permission for a sideloaded app,
   follow Pano's instructions for your Android version.
   [Pano notification-access FAQ](https://kawaiidango.github.io/pano-scrobbler/faq.html)
3. Add a **ListenBrainz-like instance** in **Configure → Services**. Use the same
   portfolio API URL and the Android token. Enable **Spotify** under **Choose
   apps**, then enable **Scrobble music** and **Submit now playing**. Turn off
   automatic app detection if you only want Spotify published.
4. Play a track, lock your phone, and check the portfolio from another device.
   If reports stop while Pano is in the background, check your device's battery
   settings. [Pano background playback FAQ](https://kawaiidango.github.io/pano-scrobbler/faq.html)

## Verify playback and artwork

Open **Dashboard → Music Status**. **Última recepción de Pano** shows whether the
portfolio received a report. **Búsqueda en Spotify** and **Portada de Spotify**
show whether the app found a matching song and fetched its artwork. Use
**Actualizar estado** to retry missing artwork for the current song.

The public card shows the artist as soon as the track is saved. The server
searches Spotify for an exact match and fetches its oEmbed thumbnail separately.
If Spotify returns an error or the result is ambiguous, the card still shows
the song, artist, and a Spotify link. [Spotify oEmbed](https://developer.spotify.com/personal/documentation/embeds/reference/oembed)

Before promoting a protected Preview, verify that an open browser receives a
WebSocket update from the deployed app after a synthetic Pano submission. Check
that a known song also receives its exact track link and cover. The offline test
suite exercises the protocol and fixtures. The Preview check covers Vercel's
native socket upgrade and the runtime Chromium download.
