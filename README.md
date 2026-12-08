# Home it

A home screen for your day, made for an old laptop with a touch screen. It shows your shift and when to leave, your to-do lists, what's on today, the week's hours and the weather, in the same comic look as [Split it](https://github.com/sherrypanaich/split-it) and Budget it.

It is one small Node.js app with no dependencies. Your data stays on your own computer in plain files.

## What it does

- **Today**: your shift, the time to leave, a rail of the day, and today's events. It turns into a countdown when it's nearly time to go.
- **Shifts**: one-off or repeating weekly, with the week's hours and estimated pay.
- **To-do lists**: one To-do list and Shopping (plus lists you make), with things that repeat daily or weekly and a priority (Low, Medium or High) on each item. High shows first.
- **Weather** for your town (Open-Meteo, no key needed), with Environment Canada's warnings and a leave time that adds minutes for snow.
- **The evening sets up the morning**: an alarm for your next shift, a night check after Goodnight, sleep sounds, and alarms and reminders that repeat.
- **Scenes and simple routines**: "when this happens, do that" for lights, the TV, music, a spoken line or an Inbox note. Never the car.
- **Knows who is home**: with a PIN chosen, the bedroom screen is open when your phone is home and asks for the PIN when it isn't.
- **Follows the clock**: light by day, dark after sunset, fully dark at night, a big clock when left alone.
- **Full screen**: opens as an app on the laptop at startup. It can also be opened from a phone if you choose to share it.

The Split it and Budget it cards show live numbers once you link those apps (both are optional):

```
node server.js mcp-key YOURNAME      # run this in the Split it (or Budget it) folder; it prints a key
node server.js link-split YOURNAME   # run this in the Home it folder; it asks for that app's address and the key
node server.js link-budget YOURNAME
```

To show calendars you already keep (Apple, Google, Outlook), share each as a link and paste the `webcal://` or `https://` address under Settings, Calendars, with a name and a colour (up to six). Ontario's public holidays show by themselves and can be switched off there. Home it reads it every 15 minutes and never writes to it. The link has to be on the internet: one that points at this computer or your home network is not read, unless you set `CAL_PRIVATE=yes` in `home-it.env` because your calendar really lives there.

Home it asks each app every few minutes, the same way an AI assistant would. The key is kept in `data/users.json` on your computer, locked with this computer's own key (`data/secret.key`), and never sent to a screen. `unlink-split` and `unlink-budget` undo it. See [CHANGELOG.md](CHANGELOG.md) for what's new.

## Voice commands ("Jarvis, lights off")

Say the wake word, then what you want: "Jarvis, lights off", "Jarvis, bedroom lights 30 percent", "Jarvis, movie mode", "Jarvis, play Taylor Swift on the TV", "Jarvis, next song", "Jarvis, wake me up at 6:30", "Jarvis, remind me in 20 minutes to check the oven", "Jarvis, what bills are due", "Jarvis, good morning", "Jarvis, add milk to shopping", "Jarvis, timer 10 minutes", "Jarvis, what's the weather tomorrow", "Jarvis, open Netflix", "Jarvis, I'm leaving", "Jarvis, goodnight". "Jarvis, help" lists more. Starting the car by voice asks you to say "yes" first. Voice works only on the Home it laptop, never on phones or other computers.

**Music** comes from Spotify (Premium): make a free app at developer.spotify.com/dashboard with the redirect address Settings, Music shows, paste its Client ID, and connect (`spotify.js`; the sign-in stays in `data/spotify.json`). **Alarms, reminders and voice timers** are kept by the laptop (`alarms.js`, `data/alarms.json`) and ring on the screen, or out loud when no screen is open.

Everything is heard on the laptop itself by [Vosk](https://alphacephei.com/vosk/), a small offline speech recogniser that runs inside the screen's browser. Nothing you say is sent anywhere, and there is no AI or account behind it: simple word rules in `commands.js` turn the words into an action. `install.sh` downloads the recogniser and its English model once (about 45 MB, into `data/voice/`) with `voice-setup.sh`. The wake word can be Jar (Jarvis works too), Oye or Computer (Settings, Voice and look).

**Your words and your accent.** When Jar hears a word it doesn't know, it asks what it means ("Did you mean light?"), remembers the answer and does what you asked; words it can't place go on the My words list in Settings, Voice, and into the Inbox. Words are kept by kind: Call (the wake word), Where (lights, rooms, devices), Action (on, off, dim) and Other. Voice training ("Jarvis, learn my voice", or the button in Settings, Voice) has you read twelve sentences; each word whisper writes wrong for your voice becomes one of your words, which are swapped in before the sentence is read (`mywords.js`). Only the words are kept, never the sound. Teaching whisper itself (fine-tuning) would need hours of recordings and a graphics card, and an initial prompt made whisper invent sentences on this laptop, so Home it corrects what whisper writes instead.

**Always listening.** So voice works with the screen asleep or Home it closed, `voice-listener.py` runs as its own service (`home-it-voice`) beside the app. It hears through the laptop's microphone with the same offline model, limited to Home it's words, and passes each sentence to the app at 127.0.0.1 with the laptop-only secret in `data/server.lock`; the app acts only on sentences that start with the wake word. `voice-setup.sh` gives it its own Python with Vosk (`data/voice/venv`, needs `python3-venv`), and it records with `arecord` (`alsa-utils`). Check on it with `systemctl --user status home-it-voice` and `journalctl --user -u home-it-voice`. Answers are spoken when the laptop has a voice installed (`sudo apt install speech-dispatcher espeak-ng` on Ubuntu); otherwise they show on screen.

**Whisper, Piper and openWakeWord (from Home Assistant’s Assist).** `voice-setup.sh` also installs the offline voice parts Home Assistant's Assist uses, each free and open source:

| Part | What it does | Where it runs |
| --- | --- | --- |
| [openWakeWord](https://github.com/dscripka/openWakeWord) 0.6.0 (Apache-2.0) | hears "Hey Jarvis" in the sound itself; a plain "Jarvis" is caught by Vosk, which then hands over to whisper | inside `voice-listener.py`, ONNX models in its own Python |
| [wyoming-faster-whisper](https://github.com/rhasspy/wyoming-faster-whisper) (MIT) | turns what you say after the wake word into words, `base-int8` model | service `home-it-whisper`, 127.0.0.1:10300 |
| [wyoming-piper](https://github.com/rhasspy/wyoming-piper) (MIT), voice `en_US-lessac-medium` | speaks answers, alarms and reminders | service `home-it-piper`, 127.0.0.1:10200 |

They talk the [Wyoming protocol](https://github.com/rhasspy/wyoming) (`wyoming.js` and the listener's small client), bound to 127.0.0.1 only, since Wyoming has no password. Whisper's and Piper's models download the first time each service starts (about 150 MB together) into `data/voice/whisper-data` and `data/voice/piper-data`; after that no internet is needed. On the Home it laptop (Core i3-1115G4, about 3 GB of memory free) the `base-int8` model (about 300 MB of memory) should take a second or two per sentence on 2 CPU threads (switch to `tiny-int8` in `home-it-whisper.service` if it feels slow). If any part is missing or stopped, voice falls back to Vosk and the system voice. Check on them with `systemctl --user status home-it-whisper home-it-piper`.

The bedroom screen listens all the time. Any other screen, and the phone, has a mic button at the top: tap it and say the command without the wake word.

## Lights (WiZ), TV (Samsung), PS5 and Away mode

- **Lights.** Home it finds WiZ bulbs on your Wi-Fi and talks to them directly (UDP port 38899), so the WiZ app and its account aren't needed and both keep working. The Lights page: all on or off, each room and bulb, brightness, white from candle to daylight, colours, WiZ scenes, "turn off in 15/30/60 min", and schedules (on, off, or a wake-up light that brightens slowly like a sunrise). Name bulbs and put them in rooms under "Names and rooms" (Blink shows which is which).
- **TV.** Samsung smart TVs from 2016 on: on, off, volume, mute, HDMI input and apps (Netflix, YouTube, Prime Video, Disney+, Spotify, Apple TV…). The first time, the TV asks whether to allow Home it: press Allow with the TV remote. To turn the TV on from fully off, switch on "Power on with mobile" in the TV's network settings.
- **PS5.** Home it sees whether it is on or resting. It wakes and rests through the TV's HDMI link: waking switches the TV to the PS5's HDMI input, and turning the TV off puts the PS5 to rest. On the PS5: Settings, System, HDMI, turn on Enable HDMI Device Link, Power on link and Power off link.
- **Away mode.** Tell Home it your phone's Wi-Fi address (or tap "Use this phone" on the phone screen while at home). When the phone has been off the home Wi-Fi for 15 minutes (you can pick 10 to 60), Home it turns off the lights and the TV, and the PS5 rests with the TV. When it comes back after dark, the lights come on warm and soft. "I'm leaving" and "I'm home" buttons, the voice command and the assistant do the same by hand. Home it only knows whether the phone is on the home Wi-Fi, never where you are.

Goodnight also turns off the lights and the TV.

## The evening sets up the morning

All of this is in Settings, Alarms and reminders, and each part is its own switch.

- **Wake me for work** sets one alarm for your next shift: the start, minus the drive, minus your getting-ready time. It follows the shift when it moves, and removing it means "not that morning". The wake-up light brightens the bedroom over the 15 minutes before it when it's dark and you're home. Home it never moves an alarm by itself: when snow is coming it asks "Wake 10 minutes earlier?" and waits for your answer.
- **Night check** runs after Goodnight and on "Jarvis, night check": the car locked, lights and TV off, an alarm in time for tomorrow's shift, fuel, and the weather, with a button beside anything that's wrong (`plans.js`).
- **Weather warnings** come from Environment Canada's public alerts for your town (`alerts.js`: free, no key, asked at most every 10 minutes). They show on Today, the Weather page and the sleep clock, and go to the Inbox once.
- **Snow and frost.** With snow or freezing rain forecast around the time you leave, the leave time moves earlier by your "extra for snow" minutes. Frost overnight adds a note to scrape the windshield.
- **Alarms and reminders that repeat** on the days you pick, by voice or on the screen (`alarms.js`).
- **Spoken heads-ups** (off at first): "Leave in ten minutes", and the morning summary when you stop the alarm.
- **Sleep sounds**: rain, a fan or soft noise, made by the laptop itself and played through `aplay` (`sounds.js`). Nothing is downloaded.
- **Scenes that do more**: a saved scene can also switch the TV, open an app on it, and start or pause music.
- **Simple routines** (`routines.js`, `data/routines.json`): at a time, around sunset, before a shift, when you come home or leave, or when an alarm is stopped; then a scene, lights off, music, a spoken line or an Inbox note. There is no car action to pick, and none can be added by hand.
- **Battery care** (Settings, Health): on Lenovo laptops, a switch that holds the charge near 60% (`battery.js`). The switch belongs to root, so the page shows one command to run once on the laptop. That command also turns battery care on at every start.

## Who's home, and the PIN

Home it knows your phone by its Wi-Fi address (the one Away mode uses). You can also save your partner's phone; nothing is switched on or off for it. Choose a PIN under Settings, Who's home and PIN, and switch the rule on. From then on the **bedroom screen** works like this (`lock.js`):

| Who is home | What the bedroom screen does |
| --- | --- |
| Your phone | Everything, no PIN |
| Only your partner's phone | Lights, TV, music, weather, timers, alarms and lists. Money, the Inbox, pay, your apps, the car and Settings ask for the PIN |
| Nobody's phone | The clock and the weather. Everything else waits for the PIN, and nothing of yours is sent to the screen |

A right PIN opens the screen for 15 minutes. Five wrong tries mean a 15 minute wait. A ringing alarm can always be stopped, the car can always be locked or turned off, and starting the car still needs your phone at home, PIN or not. The laptop's voice can't take a PIN: while something is held back it runs the house only, and with your partner home it leaves money out of what it says. Your phone and other browsers sign in with your password and are not held back.

The PIN is 4 to 8 digits, kept only as a salted hash in `data/lock.json`. A phone counts as home when it answered on the Wi-Fi in the last 5 minutes (`WHO_HOME_MS` in `home-it.env` changes that, in milliseconds). Split it and Budget it can ask who is home through the connector (`who_is_home`), and an app holding a key made on the laptop can ask whether a PIN is right (`check_home_pin`).

## Start the car (Hyundai Bluelink, Canada)

Swipe to the **Car** page (or tap the Car card on Home, or the Car card on the phone) to warm up or cool down the car before you leave. Home it picks the run time and climate from the weather where you live:

| Feels like | Run time | Inside | Front defrost | Seat, wheel, rear window |
|---|---|---|---|---|
| below -10 °C | 8 min | 23 °C | on | on (seat high) |
| -10 to 0 °C | 6 min | 22 °C | on | on (seat medium) |
| 0 to 5 °C | 4 min | 22 °C | on if 3 °C or colder | on (seat low) |
| 5 to 15 °C | 2 min | 21 °C | off | off |
| 15 to 25 °C | 2 min | 21 °C (fan) | off | off |
| 25 to 30 °C | 4 min | 21 °C, cooling | off | cooled seat if your car has it |
| above 30 °C | 6 min | 20 °C, cooling | off | cooled seat if your car has it |

Snow or freezing rain adds 2 minutes and turns defrost on. Rain or fog turns defrost on. It never runs less than 2 or more than 8 minutes. Every start can be changed before you press, and "Your car" on the car page makes it warmer, cooler, shorter or longer every time, and says which seats and wheel your car can heat.

To set it up, open the car page and type your MyHyundai (Bluelink Canada) email, password and 4-number PIN. The first time, Hyundai sends you a code by email or text. They are saved only in `data/car.json` on this computer, locked with this computer's own key (`data/secret.key`) and readable by your user only, and only sent to Hyundai. "Remove the car from Home it" deletes them.

The car page also shows locks, fuel and doors (read from what the car last reported, which doesn't wake it), with a Lock button. Home it never unlocks the car from the page or by voice: use your key or the MyHyundai app. Before a shift, Today shows when to leave, with the Start button beside it.

Safety: starting takes two taps a moment apart (one tap, or a quick double tap, does nothing), the car is never started by a timer, by voice "Jarvis, start the car" and a clear "yes" only get the Start button ready for your finger while "lock the car" and "turn the car off" are done straight away, there are at most 3 starts an hour, a Stop button shows while it runs, and the last starts are listed with where they came from. If the PIN is wrong once, Home it stops and asks you to add the car again, so Bluelink never locks it. AI assistants cannot start the car. Don't use remote start in a closed garage.

This uses the same calls as the MyHyundai app, as the open-source [hyundai_kia_connect_api](https://github.com/Hyundai-Kia-Connect/hyundai_kia_connect_api) project documents them. It is not an official Hyundai API and can stop working if Hyundai changes it. The car needs an active Bluelink plan, must be locked, in Park, with the doors, hood and trunk shut.

## Try it without installing

```
node build-preview.js
```

Then open `preview/index.html`. It runs on sample data with a pretend clock you can move through the day.

## Install on a Linux computer

You need Node.js 22 or newer and git.

```
git clone https://github.com/sherrypanaich/home-it.git ~/home-it
cd ~/home-it
bash install.sh
node server.js add-user YOURNAME
```

Open http://localhost:8100 and sign in. The first person added runs it.

### Updates

Installed from git like this, Home it checks GitHub every 10 minutes. When a newer version has been released (a tag like `v1.1.0`) it switches to it, runs its self-check and restarts; the screen reloads by itself. If the self-check fails, or the app doesn't answer after the restart, the old version comes back and the bad one isn't tried again. Work in progress on `main` is never picked up. Your `data/` folder and `home-it.env` are never touched.

### Run it as a full-screen app on the laptop

```
bash install.sh YOURNAME
```

With your name added, the installer also puts Home it in the apps menu and opens it full screen every time the desktop starts: no address bar, no tabs, signed in as you. It needs Chromium or Chrome on the computer (`sudo apt install chromium`), and the computer set to log in automatically. Leave the screen with Alt+F4.

Out of the box Home it only listens on the computer itself (127.0.0.1), so nothing else on your network or the internet can open it. ### The phone screen

Phones get their own screen at `/phone` (opened automatically on a small screen): a small remote for leaving, being out and coming home. Each phone picks its layout under "This phone" at the bottom: **One screen** (car, one Lights switch, Heading out, Needs you, to-dos) or **Two tabs** (Today for lists; House for the car, each light, the TV, PS5, Heading out and Goodnight). The choice is kept on that phone only. Money, the week, weather, light colours, the TV remote, music and the other settings stay on the bedroom screen. To use it, set `HOST=0.0.0.0` in `home-it.env` and reach the laptop over something private like Tailscale, or a tunnel you trust. Anything changed on the phone shows on the big screen straight away.

### With Docker

```
docker compose up -d
docker compose exec home-it node server.js add-user YOURNAME
```

Set your time zone in `compose.yaml` (`TZ`), so "today" and the night hours match your clock.

## All your apps together

Home it, [Split it](https://github.com/sherrypanaich/split-it) and [Budget it](https://github.com/sherrypanaich/Budget-it) run side by side on one computer. The `all-apps` folder has one command for all three: `all-apps/apps start`, `status`, `update`, and `all-apps/apps link YOURNAME`, which links your money cards and makes the Open buttons open those apps already signed in (inside this screen, with a Back button). See [all-apps/README.md](all-apps/README.md).

## Pages and the Inbox

The big screen is a row of full pages: Home, Today, Inbox, Lights, Lists, Week, Weather, Money, Car and TV & Away. Swipe left or right, or tap a name at the bottom. The Inbox shows what needs you (sent by your assistant, or added by you) next to the bills coming up from Budget it. When Split it and Budget it are linked, it also lists what is waiting in them: a payment to confirm, a bill amount to type in, your chore, new charges to check, a budget that's over. Those open the app and clear themselves once done there.

## Alexa ("Alexa, ask Home it to turn off the lights")

A private Alexa skill in your own Amazon developer account sends what you say to Home it's `/alexa` address, and
Alexa says Home it's answer. Anything Jarvis understands works, plus "how much do I have" (your Budget it
balances) and "start my car". Requests must be signed by Amazon for your skill, a new Alexa must be linked with
a code, and the car (and money, unless you switch it off) needs your 4-number voice code.
No AWS account and no cost. Setup steps: [alexa/README.md](alexa/README.md).

## Connect an AI assistant (MCP)

Home it has a connector so an assistant such as Claude or Meta's Muse can answer "what's my day like?", add a to-do, a shift or an event, or work the house: "turn the bedroom lights purple", "turn off the TV", "I've left, turn everything off". Tools: `home_status`, `set_lights`, `control_tv`, `control_ps5`, `set_away` and `home_command` (any command you could say to the screen), next to the day, to-do, shift, event and news tools. It can also fill your **Inbox** with things that need you (`add_update`, `list_updates`, `finish_update`, `snooze_update`, `remove_update`) and tell you what's due soon (`whats_due`). With Split it and Budget it linked, `money_today` gives your money across both in one answer (it only reads; changes go through their own connectors). Ask it to check your email each morning and send what needs a reply, bills to pay and reminders; you tick them off on the screen. It can't start the car, change settings or passwords.

It needs the laptop to be reachable at an https address (see the phone screen above). Then either:

- give the assistant `https://YOUR-ADDRESS/mcp` and sign in with your Home it name and password when it asks, or
- for assistants that want a key: `node server.js mcp-key YOURNAME`, and send it as `Authorization: Bearer KEY`.

`node server.js mcp-revoke YOURNAME` signs every assistant out. So does changing your password.

The connector speaks two revisions of MCP at the same address: the one assistants use today, and 2026-07-28, where every request carries its version and there is no handshake. With the newer one, a tool that can't be undone asks "are you sure" through the assistant first, and the key is taken in the `Authorization` header only. It also offers three ready-made routines as prompts (`morning_brief`, `schedule_photo`, `sunday_money_checkin`); Settings, Assistant shows the same text to copy. An assistant can identify itself with a Client ID Metadata Document (an https address as its client id) instead of registering.

## Settings

Most things are in the app under Settings: which cards show, colours, travel time to work, hourly pay, night hours, the idle clock and your town.

Optional server settings go in `home-it.env` (copy `home-it.env.example`): the port, your time zone, and the same sign-in extras as Split it (email links through Resend, Google sign-in).

## Commands

```
node server.js add-user NAME       add a person
node server.js set-password NAME   change a password (signs every screen out)
node server.js kiosk-link NAME     a one-time link that signs a screen in for good
node server.js sample NAME         fill an empty account with made-up data
node server.js list-users
node server.js link-split NAME     show Split it on the screen (also link-budget, unlink-split, unlink-budget)
node server.js mcp-key NAME        a key for an AI assistant
node server.js mcp-revoke NAME     sign every assistant out
```

## Your data

Everything is in the `data` folder: `db.json` (shifts, lists, events, settings) and `users.json` (accounts) and `oauth.json` (connected assistants), and `car.json` (your Bluelink sign-in, if you added the car), `alarms.json`, `routines.json` and `lock.json` (the PIN, as a salted hash), and `secret.key` (the key that locks the car sign-in and your other apps' keys; lose it and you add the car and link the apps again). A copy of `db.json` is kept for each of the last 30 days in `data/backups`. Those copies sit on the same disk as the data, so set `BACKUP_COPY_DIR` in `home-it.env` to a USB stick or a folder that syncs somewhere else and each day's copy goes there too. Past shifts and events are kept for two years.

## Tests

```
node --test test/*.test.js
```

`test/screens.test.js` opens every screen in a real browser at the bedroom display's size and on a phone, and fails when something is cut off or overlapping. It needs Playwright with Chromium and is skipped without it.

## Licence

MIT.
