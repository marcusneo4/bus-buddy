# Raspberry Pi kiosk setup: Bus Buddy Lite

The Pi runs **only a browser**. All API calls go through Vercel, and your LTA key never touches the Pi. (Option 3 below runs everything on the Pi instead.)

Page URL: `https://<your-app>.vercel.app/lite/?kiosk=1`  
(`?kiosk=1` hides the mouse cursor. Leave it off while you test with a mouse.)

> **Not sure which Pi you have?** Run `cat /proc/device-tree/model` on it.
> - `Raspberry Pi 4 Model B` → follow **Option 1**
> - `Raspberry Pi Zero 2 W` → follow **Option 2** (lighter; the desktop is too heavy for 512 MB RAM)

---

## Before you start (both options)

1. Deploy to Vercel with `LTA_API_KEY` set (see `DEPLOY.md`).
2. Open `https://<your-app>.vercel.app/lite/` on your phone and check that the buses load.
3. Connect the Pi to Wi-Fi, and set the timezone to Singapore:
   `sudo raspi-config` → Localisation Options → Timezone → Asia → Singapore

---

## Option 1: Pi 4 (Raspberry Pi OS **with desktop**, Bookworm)

```bash
sudo apt update && sudo apt install -y chromium-browser
```

Turn off screen blanking: `sudo raspi-config` → Display Options → Screen Blanking → **No**.

Auto-start the page on boot. Bookworm uses the **labwc** desktop:

```bash
mkdir -p ~/.config/labwc
nano ~/.config/labwc/autostart
```

Paste:

```sh
chromium-browser --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --disable-features=Translate --disable-session-crashed-bubble \
  --overscroll-history-navigation=0 --check-for-update-interval=31536000 \
  "https://<your-app>.vercel.app/lite/?kiosk=1" &
```

Reboot with `sudo reboot`. The bus board should open full screen.

> On an older Bookworm image that still uses the **wayfire** desktop, put the same command in `~/.config/wayfire.ini` under `[autostart]` as `chromium = chromium-browser --kiosk ...`.

---

## Option 2: Pi Zero 2 W (Raspberry Pi OS **Lite**, no desktop)

1. Flash **Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager, and set Wi-Fi and SSH in the Imager settings.
2. Install a minimal kiosk compositor (`cage`) plus Chromium. This uses far less RAM than the full desktop:

```bash
sudo apt update && sudo apt install -y cage chromium-browser
```

3. Enable auto-login on the console: `sudo raspi-config` → System Options → Boot / Auto Login → **Console Autologin**.
4. Start the kiosk automatically on login:

```bash
nano ~/.bash_profile
```

Paste:

```sh
if [ -z "$WAYLAND_DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
  exec cage -s -- chromium-browser --kiosk --noerrdialogs --no-first-run \
    --disable-features=Translate --disable-session-crashed-bubble \
    --disable-gpu-compositing --renderer-process-limit=1 \
    "https://<your-app>.vercel.app/lite/?kiosk=1"
fi
```

5. Give the GPU a little more memory and add swap, so Chromium doesn't run out of memory:

```bash
sudo dphys-swapfile swapoff
sudo sed -i 's/^CONF_SWAPSIZE=.*/CONF_SWAPSIZE=512/' /etc/dphys-swapfile
sudo dphys-swapfile setup && sudo dphys-swapfile swapon
```

6. Reboot with `sudo reboot`.

---

## Option 3: run without Vercel (local proxy on the Pi)

Use this if Vercel is down or you'd rather keep everything at home. The Pi then calls LTA itself.
`pi-proxy.py` uses only the Python standard library, so there's nothing to install.

```bash
git clone https://github.com/marcusneo4/bus-buddy.git ~/bus-buddy
echo "LTA_API_KEY=your_real_key" > ~/bus-buddy/backend/.env
python3 ~/bus-buddy/pi-proxy.py          # test: open http://localhost:8080/lite/
```

If the repo is private, `git clone` will ask you to sign in. Either use a GitHub personal access token as the password, or copy just `pi-proxy.py` and the `frontend/public/lite/` folder over with a USB stick (keep the same folder layout).

Start it on boot with systemd:

```bash
sudo tee /etc/systemd/system/bus-buddy.service >/dev/null <<'UNIT'
[Unit]
Description=Bus Buddy Lite local server
After=network-online.target
Wants=network-online.target

[Service]
User=pi
ExecStart=/usr/bin/python3 /home/pi/bus-buddy/pi-proxy.py
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl enable --now bus-buddy
```

(Change `pi` to your username if it's different.) Then use `http://localhost:8080/lite/?kiosk=1` as the URL in Option 1 or 2.

## Using the board

| Do this | What happens |
|---|---|
| Tap a stop tab | Shows that stop and holds it for 60 s, then goes back to switching between Opp KR Ter and Varsity Pk every 10 s |
| Hold a bus row for about half a second | Pins that service to the top of every stop (yellow corner on its plate). Hold again to unpin |
| Tap ↻ | Fetches fresh times now |
| Tap the night screen (1 am – 7 am) | Shows buses for 3 minutes |
| Tap **Roads** | Every expressway on one page: jam status, travel time each way, incidents. Needs the online (Vercel) server |
| Tap **Checkpoints** | Live camera photos for Woodlands and Tuas. Tap the small buttons to switch camera. Needs the online server |
| Tap **Shuttle** | The condo shuttle loop: where it is now and the next departures |
| Leave Roads, Checkpoints or Shuttle alone for 60 s | The board goes back to the buses by itself |

From 11 pm the colours dim, and a row says **Last bus tonight** when its bus is the last one of the night.

Reading a row: **Leave in 6 min, for the 10 min bus** means walk out the door in 6 minutes. If the next bus is too close to reach in time, the board aims for the one after it and says which one to skip. Greyed-out times are buses you can't make.

## Nightly restart (all options, recommended)

Long-running browsers slowly use more memory. Restart the Pi at 4 AM every day:

```bash
sudo crontab -e
# add this line:
0 4 * * * /sbin/reboot
```

## Dim the backlight at night (optional)

The board already uses darker colours from 11 pm. To also turn down the screen's backlight, find the backlight device first, because its name differs between display versions:

```bash
ls /sys/class/backlight
# e.g. 10-0045 or rpi_backlight
cat /sys/class/backlight/<dev>/max_brightness
```

Then add two lines to root's crontab (`sudo crontab -e`), replacing `<dev>` with the name you found:

```bash
0 23 * * * echo 40 > /sys/class/backlight/<dev>/brightness
0 7 * * * echo 255 > /sys/class/backlight/<dev>/brightness
```

The brightness range differs by display (check `max_brightness`; some go to 31, not 255). Pick a night value you can still read from the door.

## Screen rotation (official 7" display mounted upside down)

Add `display_lcd_rotate=2` to `/boot/firmware/config.txt`, or use Screen Configuration on the desktop (Pi 4).

## Troubleshooting

| Problem | Fix |
|---|---|
| Board shows "Can't reach server" | Check Wi-Fi: `ping vercel.com` |
| "LTA data unavailable" | Check that `LTA_API_KEY` is set in Vercel → Settings → Environment Variables, then redeploy |
| Screen goes black after 10 min | Screen blanking is still on. Redo the raspi-config step |
| Stuttering on the Zero 2 W | Make sure you used Option 2 (no desktop) and the `--disable-gpu-compositing` flag |
| Wrong time on the clock | Set the timezone to Asia/Singapore (the page always shows SG time, but the Pi needs the correct UTC time from the network) |
