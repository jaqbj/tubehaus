# Testing TubeHaus on an LG webOS 3 TV (2016–2017)

This branch (`webos3`) has an **experimental** build of the TubeHaus web app for LG TVs with webOS 3.0 / 3.5,
whose browser is Chromium 38. It has never run on such a TV yet: you are the first. Newer LG TVs (webOS 4 and
later) already work and are not what this is about.

You need:

- **A computer that runs Docker** (Linux server, NAS, or a PC with Docker Desktop), on the same network as the TV.
  It runs the TubeHaus server.
- **A computer with Node.js 22 or newer** for installing the app on the TV (can be the same one).
- **The TV**, and a free LG developer account (made on the TV in step 2).

It takes about 20 minutes.

---

## 1. The server (Docker)

```sh
git clone -b webos3 https://github.com/jaqbj/tubehaus.git
cd tubehaus
cp .env.example .env
```

Open `.env` and set these lines (replace `192.168.1.50` with this computer's address on your network):

```sh
TUBEHAUS_SITE=:80
TUBEHAUS_HTTP_BIND=8080
TUBEHAUS_HTTPS_BIND=8443
TUBEHAUS_URL=http://192.168.1.50:8080
TUBEHAUS_WARP=0
```

- `:80` with `TUBEHAUS_HTTP_BIND=8080`: plain HTTP on port 8080, no certificates (fine on a home network).
- `TUBEHAUS_HTTPS_BIND=8443` only keeps port 443 free on this computer; nothing listens there.
- `TUBEHAUS_WARP=0`: YouTube is reached straight from your connection. With WARP (the default) YouTube often
  answers "Sign in to confirm you're not a bot", which gets in the way of testing.

Start it:

```sh
docker compose pull
docker compose up -d
docker compose logs tubehaus | grep "setup code"
```

Open `http://192.168.1.50:8080` in a browser on any computer or phone, type the setup code, and choose how the
server is used (**no sign-in** is the simplest for a test). Play any video there once to check the server works.

The web app is served straight from this folder (`web/`): `git pull` later brings fixes with no restart.

## 2. Developer Mode on the TV

1. On the TV, open the **LG Content Store**, search for **Developer Mode** and install it.
2. Open it, sign in with an LG developer account (free; make one at
   [webostv.developer.lge.com](https://webostv.developer.lge.com) → Sign in → create account).
3. Turn **Dev Mode Status** on. The TV restarts.
4. Open Developer Mode again and turn **Key Server** on. Note the **IP address** and the **passphrase** it shows.

Developer Mode stays on for 50 hours; the same app extends it (**Extend**). When it runs out, apps installed this
way disappear and have to be installed again.

## 3. The TubeHaus app on the TV

On the computer with Node.js:

```sh
npm install -g @webos-tools/cli
ares-setup-device
```

In `ares-setup-device` choose **add**, then: name `tv`, the TV's IP address, port `9922`, user `prisoner`,
password empty. Then:

```sh
ares-novacom --device tv --getkey        # type the passphrase the TV shows
```

The app: either the ready one from the TubeHaus release,
[TubeHaus-webOS-2.2.0.ipk](https://github.com/biolend83/tubehaus/releases/download/v2.2.0/TubeHaus-webOS-2.2.0.ipk),
or build it from this checkout (needs ImageMagick, or macOS):

```sh
tv-apps/build-webos.sh                   # -> TubeHaus-webOS-2.2.1.ipk
ares-install -d tv TubeHaus-webOS-2.2.1.ipk
```

Open **TubeHaus** on the TV, type `http://192.168.1.50:8080` (your server) and choose **Open**. From then on it
opens your server by itself; press any button during "Opening…" to change the address.

## 4. What to try, and what to send back

Go through these with the remote and note what happens:

1. **Start:** does the home screen appear (not a blank or white page)? How many seconds does it take?
2. **Look:** colours (dark theme), the top bar, the menu on the left, video thumbnails in rows of 4.
3. **Remote:** arrows move a visible focus ring; OK opens; Back goes back (and closes the app on the first screen).
4. **Playing:** open a video. Does it start, with sound? Which quality does the player's quality button show
   (HD, 4K)? Does seeking work (Left / Right)?
5. **Menus:** the avatar at the top right: can you move down into its menu?
6. **Search** with the on-screen keyboard; **Shorts**; **Music**.

**Send back** (any of these helps):

- **The server's log of what the TV reported.** The app tells the server where it stalls and every error it hits:

  ```sh
  docker compose logs tubehaus --since 30m | grep player
  ```

  Look for lines with `ev=error`, `ev=reject`, `ev=legacycss` and `ev=alive10s` (`step=rendered` there means
  the app started). `ua=` shows the TV's browser version.
- **Photos of the screen** where something looks wrong.
- **The TV's details:** `ares-device -i -d tv`.

If you use an AI coding agent: [CLAUDE.md](CLAUDE.md) tells it how to look into the TV directly (DevTools,
screenshots, remote key presses) and how the build for old TVs works.

## 5. Updating

When there are fixes:

```sh
git pull
```

Then close and reopen TubeHaus on the TV. No restart of the server is needed. (Only a change to
`docker-compose.yml` would need `docker compose up -d` again.)

## Known gaps on webOS 3 (expected)

- **Sliders** (volume, progress in some places) don't show how full they are: their fill comes from a CSS variable
  set per element, which this browser can't use.
- **Relative times** ("3 days ago") are in English whatever the interface language.
- **HDR videos** play in SDR; **4K** depends on whether the TV's web player decodes 4K VP9, otherwise 1080p.
- **Sticky headers** scroll away; some small details of the layout differ from newer TVs.
- **Speed:** the app is about 1.4 MB of JavaScript for a 2016 TV; the first start can take several seconds.
