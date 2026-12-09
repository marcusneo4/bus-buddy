# Raspberry Pi kiosk setup: Bus Buddy Lite

The Pi runs **only a browser**. All API calls go through Vercel, and your LTA key never touches the Pi.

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

## Nightly restart (both options, recommended)

Long-running browsers slowly use more memory. Restart the Pi at 4 AM every day:

```bash
sudo crontab -e
# add this line:
0 4 * * * /sbin/reboot
```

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
