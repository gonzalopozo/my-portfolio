# Set up the portfolio music card

The card reads your current or most recent track from ListenBrainz. You can
keep using Spotify Free and Last.fm Free. ListenBrainz publishes listening
history, including in its public data dumps. [ListenBrainz data policy](https://listenbrainz.org/about/)

## Connect your accounts

1. Sign in to Last.fm. In **Settings → Applications**, find **Spotify
   Scrobbling** and select **Connect** if it is disconnected. Sign in to
   Spotify and authorize the connection. Play a song and look for it under
   **Recent Tracks** on your Last.fm profile. [Last.fm Applications](https://www.last.fm/settings/applications)
2. Sign in to ListenBrainz with a free MetaBrainz account. Open **Settings →
   Connect services**, choose **Last.fm**, and enter your Last.fm username.
   Use Last.fm as the single ListenBrainz import source for those Spotify plays
   to avoid duplicates. [ListenBrainz connected services](https://listenbrainz.org/settings/music-services/details/)
3. Open your ListenBrainz profile and play another song on Spotify. Check the
   profile during the song and again after Last.fm records it. The import can
   take time. The portfolio will show the latest completed listen whenever
   the live track is absent. [ListenBrainz API](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html)

## Configure the portfolio

Set the server-side variable `LISTENBRAINZ_USERNAME` to the username shown on
your **ListenBrainz profile**. It is a public identifier and requires no API token.
The example below uses a placeholder username.

```dotenv
LISTENBRAINZ_USERNAME=your-listenbrainz-username
```

- **Local development**. Add the variable to `.env.local` and restart the
  development server.
- **Vercel**. Open the project’s **Settings → Environment Variables**. Add the
  variable to **Production** and any **Preview** environment where you want
  the card active. Deploy again using the project’s usual release workflow.
  [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)
- **Disable the feed**. Leave the variable blank to show the card’s empty state.
  After the cutover, the portfolio no longer uses the old Last.fm credentials.

## Check the connection

Open the homepage and check the card after a new track reaches ListenBrainz.
In the admin dashboard, open **Music Status** and select **Actualizar estado**
to refresh the portfolio’s cached view. The button reads what ListenBrainz has
already imported. If the track is still absent, check the import status under
ListenBrainz’s connected services. If only the cover is missing, the card can
still display the song and artist.
