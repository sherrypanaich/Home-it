# What's new in Home it

## v2.4.1 · December 3, 2026

**A bug-fix release.** Every part of Home it was read through and every screen opened, looking for things that were quietly wrong: the car, the voice, Away mode, the lights and the bedroom screen. Nothing new to learn; things now do what they say.

### Fixed
**The car**
- **"Jar, lock the car" and "Jar, turn the car off" really do it.** Since the new design, Home it answered "Locking the car" or "Turning the car off" and then nothing reached the car: it stayed unlocked, or kept running. Both are now sent to the car the moment they are said, and show in the car's history as "by voice".
- **"Don't start the car" no longer asks to start it.** Neither do "cancel the car start" or "never mind the car". A question such as "is the car on?" or "how much gas is in the car?" opens the Car page instead of asking "Start the car?".
- **Starting by voice always ends with your finger.** "Jar, start the car" brings up the Start button (waking the night clock if it has to), a clear "yes" gets it ready, and your tap starts the car. When the always-on listener wasn't running, a spoken "yes" at the right moment could start the car by itself; now it never can. With no screen open, Home it says so straight away instead of asking a question nobody can finish.
- **"Unlock the car" tells the truth.** It answered "Unlock it on the Car page", which has no Unlock button. It now says Home it doesn't unlock the car by voice: use your key or the MyHyundai app.
- **The car isn't asked to start twice.** A second Start while it is already running is refused, instead of using up one of the hour's three starts. And when the Wi-Fi blinks while Home it waits for the car, it keeps asking instead of showing "The car didn't start" for a car that is running (which also hid the Turn car off button).
- The lock row no longer shows "Locked" with a tick when the car hasn't reported its locks.
- The car's history reads "Yesterday, 2:48 PM" again, not "2:48 PM Wednesday".

**Home and Away**
- **"Heading out" stays out.** With "Off when I leave" on, pressing Heading out (or saying "I'm leaving") was undone within a minute because your phone was still in the house, and after dark the lights came back on behind you. Home it now waits until the phone has really left, then welcomes you back when it returns. "I'm home" still works any time.
- **Lights turned off during a wake-up light stay off.** Turning them off, Goodnight or leaving while the wake-up light was brightening lasted half a minute, then they came back on.
- **A light found again at a new address shows up by itself,** without reopening the page.
- **A sheet left open no longer keeps the bedroom screen bright all night.** Two minutes after the last touch it closes and the night clock comes up. A ringing alarm or a running timer still stays.

**Voice**
- **To-dos that mention the car, the TV or an alarm are to-dos.** "Add car wash to the shopping list" opened the Car page, "put car wash on my list" asked to start the car, "remind me to wash the car" opened the Car page, and "add an alarm clock to the shopping list" asked what time to set the alarm.
- **Times are heard whole.** "Timer one hour thirty minutes" and "an hour and a half" set 60 minutes; they set 90 now. "Set an alarm for 630" works.
- **"Remind me tomorrow at 9 to call the bank"** was saved as "morrow to call the bank", for today. It is now "call the bank", tomorrow.
- **"What time do I work?"** and "what time do I have to leave?" answer with your shift, not with the clock. "What's on my list?" reads the Today list.
- **Lights:** "lights 30" sets 30% (it only turned them on), "close the lights" turns them off (it turned them on), "TV time" is the light scene again, and a mode Home it doesn't know ("sleep mode") no longer turns every light on. "Show the lights" opens the page.
- Small wording: "in 1 hour and 1 minute", and "Good morning" after a finished shift says work is done instead of "No work today".

**Screens**
- **Inbox:** items with a long note were squeezed until the last line was cut off. Each item now keeps its height and the list scrolls.
- **Weather:** the chance-of-rain line under the next 12 hours was cut off.
- **Colour and timer:** what scrolled behind the Done button showed through underneath it. Done now sits on a solid bar across the sheet.
- The voice tip on Today suggested "Jar, start the car" again; it is back to "Jar, lights off", as v2.3.2 meant.

### Security
- **"Is your phone home?" now needs a real answer.** The bedroom screen starts the car, and opens the money apps signed in, only while your phone is on the home Wi-Fi. That check could pass for a phone that had left hours ago, because the laptop still remembered it and was only part-way through asking. Now the phone has to actually answer. With the phone asleep this can take a few seconds longer. The passenger's seat uses the same check.
- An assistant's "say a home command" tool still can't touch the car, and now says so for locking and turning off too.

## v2.4.0 · December 3, 2026

**Know what's answering, save your own scenes, and a warmer car after a cold night.** Plus the small things that were off on the bedroom screen and the phone.

### New
- **Device health.** Settings has a new page listing every light, the TV and the PlayStation: whether it answers right now, when it last did, and its address on your Wi-Fi. "Find again" looks for all of them at once. A TV or PlayStation that is simply off isn't counted as a problem. The page also explains how to stop addresses changing: reserve one for each device in your router.
- **Your own scenes.** Set the lights how you like them, open "Colour and timer", type a name such as Movie and save. Tap the name later and every light goes back to exactly that: on or off, brightness, white or colour. Saving the same name again replaces it. Up to 12. Scenes cover lights only for now, not the TV.
- **A cold night changes the car warm-up.** The plan used only the temperature right now. It now also looks at the coldest point of the last 10 hours. If the night was at or below 2° and clearly colder than now, the car runs 2 minutes longer with defrost on, and below freezing the wheel and your seat warm too. The reason shows with the plan ("it was -9° overnight"). The car still starts only when you press Start, say it or ask an assistant. Nothing starts it by itself.

### Improved
- **A test that looks at every screen.** Before a release, every screen is now opened in a real browser at the bedroom display's size and on a phone, in the day and at night, and the check fails if anything is cut off, overlapping or broken. The layout fixes below were all invisible to the old tests.

### Fixed
- **Choices that ran into each other on the phone.** "Once, Every week, Every month, Every year" on Add an event overlapped, and "Wake-up light" spilled out of its button. Each choice now gets the room its words need and wraps to two lines before it collides.
- **Wake-up light and timers on the phone.** The form was wider than its card, so the time box, the stepper and Save were cut off at the right edge.
- **Week on the phone.** "32 hours this week" was squeezed into a thin column beside its buttons. The buttons sit under the words now.
- **Budgets in Money details.** Amounts read "$212 of $400," with a stray comma at the end.
- **Settings list on the bedroom screen.** With the new pages the list had grown past its card and Sign out hung off the bottom.
- **Voice hint with no lights.** The hint said "lights off" in a home with no lights. It now suggests something that works: a timer on Today, "goodnight" in Room.

## v2.3.2 · December 3, 2026

### Fixed
- **The car can't start from a quick double tap.** On the big screen, Start car still needs a second tap, but now only one made on purpose: a second tap within a moment of the first (a sleepy double tap) is ignored.
- **Voice is much stricter about the car.** "Jar, start the car" only counts when both of Home it's ears heard "car", and it still waits for a clear "yes" (or "start it"). "Okay", "go" or "sure" no longer count, and saying "no" keeps the car off.
- **No need to speak up.** The laptop's quiet microphone is now turned up automatically (up to 8 times) before Home it listens, so normal talking works from across the room.
- **Better hearing after "Jar".** Home it hears each sentence twice: with whisper, and with the offline recogniser that knows only Home it's words. It uses whichever makes sense as a command, and whisper's words for song and artist names. A short pause mid-sentence no longer cuts you off, and "hey Jar" or "okay Jar" wakes it too.
- **Piper's natural voice all the time.** On the laptop, answers, alarms and reminders are spoken by Piper whether the screen is on or off, instead of the browser's robotic voice while the screen is on. If Piper isn't running, the old voice fills in.
- **It asks when something is missing.** "Jar, turn on alarm" asks "What time should I set the alarm for?" and listens for the answer without "Jar" again. The same for "set a timer" (for how long?) and "set a reminder" (what, then when). If it doesn't catch the answer it asks once more; "never mind" stops it.
- **Many more ways to say things.** "Set alarm", "get me up at 7", "I need to wake up at 6", "countdown 10 minutes", "how much time is left", "reminder at 6 pm take medicine", "don't let me forget to take out the trash at 7", "it's too dark", "lights half", "turn it up" (the music when it's playing), "play station off", "put bread on my list" and more. About 170 everyday phrasings are now checked by tests.
- **When it doesn't understand, it says what it heard** and suggests the closest command ("I heard “the bill stuff”. Did you mean “What bills are due”?"). Say yes and it does it.
- The big screen's backup voice works again on the laptop (`--enable-speech-dispatcher`), and whisper is tuned for Home it's words.
- The voice tip on Today now says "Jar, lights off" instead of suggesting starting the car.

## v2.3.1 · December 3, 2026

### New
- **You can always see whether voice is listening.** The voice pill on Today and Room now says "On · hears you even with the screen dark" (or why it isn't), and a small mic on the side rail shows On or Off on every screen.
- **The screen glows while it's listening.** After "Jar", the edges of the screen light up and the mic pulses until it has heard you, then the answer shows.

### Changed
- **Jar is now the wake word on your laptop too.** Homes still set to the old "Oye" move to "Jar" once (you can switch back in Settings, Voice and look).
- **Room is tidier:** the TV shows once (its card on the right, with power and apps), music and offline lights sit under the tiles, and "Set up lights and devices" moved to the bottom of the right column, so nothing is cut off at the bottom of the screen.

### Fixed
- The big screen now reloads by itself after Home it updates, even when it was left open the whole time.
- The new voice parts (whisper and Piper) now install on the next update after `python3-venv` is added, instead of waiting a day.

## v2.3.0 · December 3, 2026

**Home it, like a smart speaker.** Say "Jar" and ask for music, an alarm, a reminder or the day ahead, even with the screen dark.

### New
- **"Jar", a quick wake word**, now the one Home it starts with. Jarvis still works too, and you can still pick Oye or Computer in Settings, Voice and look. Or just say "Jar, change the wake word to Oye".
- **Always listening, even with the screen dark.** A small helper runs on the laptop all the time, so "Jar, lights off" works when the display is asleep, the sleep clock is up, or Home it isn't open at all. It starts with the laptop and comes back by itself if it stops.
  - Everything stays on the laptop: speech is recognised offline, and nothing you say is recorded or sent anywhere.
  - Say the wake word alone and it chimes, then listens for the next few seconds.
  - When a screen is open, the answer shows and is spoken there. With no screen open, the laptop answers out loud.
- **Music with Spotify.** "Jar, play Taylor Swift", "play my chill playlist on the TV", "play Bad Guy by Billie Eilish", "pause", "next song", "turn the music up", "what's playing", "add this song to the queue", "shuffle on", "like this song".
  - Plays on the TV, your phone or the laptop, wherever Spotify is open. When you ask for the TV and Spotify isn't open there, Home it opens it.
  - Your own playlists and favourite artists are recognised by name. "Stop" pauses the music.
  - Set it up once in Settings, Music (it needs Spotify Premium). A Music card on Room shows what's playing, with Back, Pause and Next.
- **Alarms and reminders that ring with the screen dark.** "Jar, wake me up at 6:30", "set an alarm for 7 am with music", "remind me in 20 minutes to check the oven", "remind me at 5 pm to call mom", "when is my alarm", "cancel my alarm", "snooze". The screen shows Stop and Snooze while it rings; with no screen open, the laptop says it out loud. Also in Settings, Alarms and reminders.
- **More to ask**: "good morning" (the time, weather, your day and bills due), "what bills are due", "when do I work next", "when should I leave", "what's next", "what's tomorrow", "what's the weather tomorrow", "what's on my shopping list", "what day is it". And a few for fun: "tell me a joke", "flip a coin", "roll a die".
- **Much better hearing after "Jar".** Home it now uses the free, open-source voice parts from Home Assistant's Assist, all running on the laptop with no internet and no account:
  - After "Jar", Home it hears your whole sentence with **faster-whisper**, so song and artist names, reminders and longer asks come through far more accurately.
  - **Piper** gives answers, alarms and reminders a natural voice when no screen is open, instead of the robotic system voice.
  - Say "Jar" as always: the offline recogniser catches the wake word, and whisper hears the rest. "Hey Jarvis" (openWakeWord) is used when the wake word is set to Jarvis. If whisper or Piper isn’t running, voice carries on with the old offline recogniser and system voice.
  - Settings, Voice and look shows "with whisper hearing the rest" when it’s all running.
- **Kitchen timers by voice keep counting with no screen open**: the laptop says when they're done.
- **New Home iT logo** on the app icon, the phone's home screen icon and the sign-in pages: the house with its door lit.

### Changed
- **Voice works only on the Home it laptop.** Phones and other computers no longer show a mic or listen; voice settings say so there. Home it also no longer falls back to the browser's own speech typing, which sent your voice to the browser maker.

### Fixed
- Picking a wake word in Settings now saves it (it used to go back on its own).
- Jarvis is now in the word list the offline recogniser listens for, so it's heard reliably.

## v2.2.0 · December 3, 2026 (shipped in v2.3.0)

### New
- **Inbox and Week tabs** next to Today, Room and Money, on the big screen's rail and the phone's tab bar. The Inbox tab shows how many things need you.

## v2.1.2 · December 3, 2026

### New
- **Passenger seat, only when they're home.** Starting the car has always warmed the driver's seat only. In Settings, Car you can now add a passenger's phone: when that phone is on the home Wi-Fi as you press Start, their seat warms (or cools) like yours. When it isn't, only your seat does. The back seats are never switched on.

## v2.1.1 · December 3, 2026

### Improved
- **Lights in the same room are one light.** When two or more lights share a room, Room and Today show a single tile with the room's name, such as Bedroom. One tap turns them all on or off, and one slider sets their brightness together. Each light can still be renamed or moved to another room in Settings.
- **No mouse arrow when you use touch.** Touching the screen hides the arrow, and it comes back when you move a mouse or trackpad.

### Fixed
- **Lights and TV are found again when their address changes.** Some routers don't pass "who's there?" messages between devices, so after a bulb was set up again, or the router handed out new addresses, Home it kept saying the lights weren't answering. Home it now also asks each address on the home network by itself, and finds the TV again by its Wi-Fi address.
- **"Split it isn't running" after an update.** The `apps` commands lost track of Split it and Budget it each time Coolify redeployed them under a new container name. `apps.conf` can now hold just the start of the name, which stays the same.

## v2.1.0 · December 3, 2026

**Only the new look.** The old screens are gone; everything they did now lives in the new design.

### New
- **Colour and timer** for the lights, from Room: pick all lights, a room or one light, then a white (Candle to Day), a colour or a WiZ scene, and turn them off in 15, 30 or 60 minutes. The off time shows on Room with a Cancel button.
- **TV apps and inputs**: when the TV is on, Apps opens Netflix, YouTube and the rest, and switches HDMI inputs.
- **PS5 is plugged into** (Settings, TV, PS5 and away): waking the PS5 switches the TV to that input.
- **Inbox**: add your own item with the box on top, and the pencil on each item makes it a to-do or removes it.
- **Sign-in and join pages** in the new design, light by day and dark when your device is.

### Removed
- **The classic screens** (big screen and phone) and their files. Old `/classic` and `/classic-phone` bookmarks open the new screens.
- Ticking off an event as done. Events stay on the agenda until their day is over.

## v2.0.1 · December 3, 2026

### Fixed
- **Opening YouTube, Netflix and other apps on the TV.** Some Samsung TVs (2017 models among them) ignored Home it's request to open an app, so tapping YouTube did nothing. Home it now asks the TV the way those sets understand, and falls back to the old way for the others.

## v2.0.0 · December 3, 2026

**A whole new look.** Home it is rebuilt on the new Home iT design system: a calm screen that reads like a house at night, warm amber for whatever is on, and big type you can read from the bed.

### New
- **Bedside display, three screens** on a rail down the left side:
  - **Today**: the clock, a greeting, daylight left on a sun arc, the weather, today's shifts and plans with the next one marked, what needs you, your to-dos (tick them, or add one), when to leave for your shift with a Start car button (tap twice to start), and what's still on with a Heading out button.
  - **Room**: every light, the TV and the PS5 as tiles (tap to switch), brightness sliders for the lights that are on, the TV's power, volume and mute, Goodnight, Lights on, Relax and Heading out, and Off when I leave.
  - **Money**: safe to spend from Budget it, who owes what from Split it, your budgets, and the bills coming up in the next 30 days. Hide amounts turns every figure into dots.
- **Sleep clock.** During the night hours, and after Goodnight until the morning, the display shows only a big dim amber clock (no blue light), tomorrow's shift, and buttons for a low lamp or to show the screen.
- **Three looks**: Night (warm charcoal), Day (linen, from sunrise) and Sleep (black and dim amber). Auto follows the sun.
- **Phone**: Today, Room, Money and More, with tabs at the bottom.
- **Pages for everything else**, opened from Today's links or More: **Lists** (all your lists side by side, repeat a to-do every day or week, edit, move, add your own lists), **Week** (shifts and events by day, add or change a shift, usual shifts, copy last week), **Pay** (hours and pay by week), **Add an event**, the full **Inbox** with bills, **Weather** (the next 12 hours, the next days, and what to wear), **Car** (fuel, locks, doors and tires, lock, start, change this start, history, and signing in to Bluelink) and **Money details** (budget meters, who owes who, and what happened lately in Split it).
- **Settings** in one place: lights (rename, rooms, blink, wake-up lights and timers), TV, PS5 and away (which phone is yours, away after, welcome home light), home screen and night (which cards show on Today, dark and wake times, the big clock when idle, the bedroom laptop, the on-screen keyboard), car, voice and look, and general (city, pay rate, travel time, calendar link, app addresses).
- **Kitchen timer** with quick times and a name; it rings on the screen and shows on Today and the sleep clock.
- **Apps menu** for Split it and Budget it, a **big clock** after the screen sits untouched, and an **on-screen keyboard** for the laptop's touch screen.
- **Jarvis** can be the wake word instead of Oye (Voice and look). Oye stays the default.
- **More**: quick links to every page, hide amounts, Company, Settings, and a link to the classic screen.
- Kinder loading and offline notices, and every remove asks for a second tap.

### Removed
- **The Luffy and Hancock guides** and their art, everywhere: the classic screens, the phone, and the sign-in and join pages.

### Security
- Other websites can't make a signed-in browser change anything in Home it.
- One address can't fill the list of connected assistants.
- Only the screen on the Home it laptop can become the bedroom screen, and from the bedroom screen the car starts or unlocks, and the money apps open signed in, only while your phone is home. Locking and stopping the car always work.

### Fixed
- Adding your car shows the code step again (from v1.5.2).

### Still on the classic screen for now
- Light colours, TV apps and inputs. Open them under More, or at `/classic` (`/classic-phone` on a phone).
- Alarms, the night check, sleep sounds and the server page from the design system aren't built yet; they need new parts on the laptop first.

## v1.6.0 (never shipped on its own; part of v2.0.0)

**Your life admin in one place.** A new Inbox page for things that need you, which your assistant (Muse, Claude) fills in, and your bills and subscriptions from Budget it.

### New
- **Inbox page**, right after Today: what needs you, like "Reply to Maya about Saturday", "Pay the Hydro bill" or "Renew your licence". Each one says what kind it is (reply, to do, reminder, bill, heads-up), who it's about, a short note, and when it's due; late ones turn red and urgent ones go to the top. Tick it when it's handled, or tap it to snooze it (an hour, this evening, tomorrow, next week), make it a to-do, or remove it. Snoozed ones come back by themselves; finished ones stay a week, with an Undo. Add your own with the box on top.
- **Bills coming up**, next to it: the bills and subscriptions Budget it found, plus bills your assistant sent, for the next five weeks. What's due in the next 7 days, what your subscriptions cost a month and a year, and which are already paid. Hidden while Company is on.
- **Home shows it too**: "3 need you" and the next bill this week ("Rent $1,200 due Friday") sit above the Today list; one tap opens the Inbox. The Inbox tab shows how many need you.
- **Phone**: a new Inbox tab with the same list and bills, and the same two buttons on Today.
- **Assistant connector**: new tools `add_update`, `list_updates`, `finish_update`, `snooze_update`, `remove_update` and `whats_due` (bills, due Inbox items, events and shifts in one list). An assistant gives each item its own key, so sending it again updates it instead of adding a second one. Home it still has no AI inside: the assistant decides what to send, you decide what to do with it.

### Removed
- **The News page**, on the big screen and the phone, its news-site setting, and the assistant's add_news, list_news and remove_news tools. The Inbox takes its place: an assistant that sent you stories can send them as heads-ups ("FYI") with add_update. Saying "Oye, news" now opens the Inbox.

### Improved
- Budget it's bills come in as numbers (Budget it v1.3.0), with a fallback that reads older Budget it answers.
## v1.5.2 (never shipped on its own; part of v2.0.0)

### Fixed
- **Adding your car: the code step shows up.** After you typed your Bluelink sign-in, the big screen stayed on the form and never showed where Hyundai should send the code, or the box to type it in. It now moves to the next step by itself.

## v1.5.1 · December 3, 2026

### Fixed
- **Adding your car works again.** Hyundai's site was turning Home it away with a 403 before it even checked the sign-in. Home it now connects to Hyundai the way other apps do.
- When adding or using the car fails, Home it writes the step and Hyundai's answer to its log (never your email, password or PIN), so problems are quicker to find.

## v1.5.0 · December 3, 2026

### New
- **Voice commands.** Say "Oye", then what you want: lights, to-dos, the timer, the weather, your day, money, the TV, the PS5, Away mode, Goodnight, or a page to open. Heard offline on the laptop (Vosk); nothing leaves the house, no AI, no account. Wake word Oye, Hey home or Computer; spoken answers when the laptop has a voice. A mic button on the big screen and the phone listens once without the wake word. Starting the car by voice asks for "yes" first.
- **Lights page (WiZ).** Finds your WiZ bulbs on the Wi-Fi and controls them directly: all on or off, rooms, each bulb, brightness, warm to daylight white, colours, all 32 WiZ scenes, turn off in 15/30/60 minutes, and schedules including a slow wake-up light. Name bulbs and put them in rooms; Blink shows which is which.
- **TV & Away page.** Samsung TV on, off, volume, mute, HDMI input and apps. PS5 status, and wake or rest through the TV's HDMI link. Away mode turns off the lights and TV when your phone leaves the home Wi-Fi, and puts the lights back on when you come home after dark; "I'm leaving" and "I'm home" buttons too.
- **Assistant connector (Muse, Claude).** New tools: home_status, set_lights, control_tv, control_ps5, set_away and home_command.
- Goodnight also turns off the lights and the TV.
- Phone: a Lights tab with the lights, TV, PS5 and Away, and a mic button at the top.

### Improved
- The screen's browser allows the microphone and sound without asking, so voice works from the moment it starts.

## v1.4.0 · December 3, 2026

### Your apps, linked
- One command for all three apps: `all-apps/apps start`, `stop`, `status`, `update`, `logs`. It finds each app by itself, in Docker, as a service or in a folder. `all-apps/compose.yaml` builds and runs all three in Docker on a fresh computer.
- `apps link YOURNAME` links everything at once: Home it's Split it and Budget it cards, and Budget it's Split it connection. No more copying keys by hand.
- Open opens signed in: the Money page's Open buttons, and the phone's money boxes, open Split it and Budget it as you, with no sign-in page. On the bedroom screen they open inside Home it, with a big "Back to Home it" button, so you never end up stuck in a full-screen window.
- "Your apps" button (four squares) next to Settings on the big screen, and Apps on the phone. Split it and Budget it get the same button.
- New settings SPLIT_IT_URL and BUDGET_IT_URL in home-it.env say where the other apps are. What you type in Settings, under Links to your other apps, still wins.

### Also in this update: swipe pages, News and car start (planned as v1.2.0, never released on its own)

#### Simpler Home and a full polish pass
- Home is now only today and right now: the Today card, the weather with what to wear, one big "Hold to start" car button set for the weather, and Goodnight.
- Lists have their own page: Later and Shopping side by side, each with its own add box on top, big rows you tap to tick, finished ones sink to the bottom, and a "Clear done" button. Week, Weather, Money, Car and News keep theirs.
- Make your own lists: "+ New list" on the Lists page, up to eight, each with its own add box. A to-do can be moved to any of them, and the assistant connector can read and add to them by name.
- News picked for you: an assistant you connect can send a few stories a day to the top of the News page, marked "For you", on the big screen and the phone. It keeps the newest 12 for three days, and each has a Remove button. Home it itself still has no AI inside.
- Home's Today card shows the whole day and scrolls if it is long, instead of "+ 2 more today".
- Company now hides pay as well as money: shift pay, the week's pay and the pay bars show hours only.
- Settings opens as a small popup under its button, with three tabs: Everyday, Home page, More. Editing a to-do is a small popup too, and the shift and event forms are panels over the page. Tap outside to close.
- Today page: three clear tiles, tap a to-do row to tick it, done items sink and fade, tomorrow in three short lines.
- Week page: day blocks, an Edit pill on each shift and plan, week-by-week and month-by-month pay bars.
- Weather page: the next 12 hours as one temperature line, a full week of days, better what-to-wear advice.
- Money page: names and amounts in columns, green for owed to you, red for you owe, days until each bill, "Updated x min ago".
- Car page: big hold button that fills as you hold, clear starting / on / failed states, side pages open beside the button.
- News page: story pictures, a "News from" picker with ready-made sources, clearer can't-reach messages.
- Phone: News tab, Weather and Money cards, matching colours, shorter car card.
- Adding a shift takes two taps (day, then your usual shift). Adding an event has day, time and repeat buttons.
- Timer: "+1 min" and "+5 min", shows on the idle and night screens, bigger "Time's up!".
- Dark look is softer on the eyes; the night screen keeps a faint clock; page changes are quicker.
- Messages no longer cover the page tabs.

#### New (latest pass)
- Timer in the top bar: pick 5 to 45 minutes, it counts down there and chimes when done.
- Weather page says what to wear ("Coat weather. Bring an umbrella.") and shows each day's low and high as a bar.
- Money page shows budgets as bars: green, yellow when nearly used, red when over.
- Each page has its own colour on its title and tab.

#### Improved (latest pass)
- Today page: the add box sits at the top of the to-do list, plans and tomorrow share one panel, weather has its own.
- Home: a "+ To-do" button jumps straight to typing a to-do.
- Car page: start on the left, everything else on the right, and a one-tap "Lock it" when the car is unlocked.
- Faster: only the page you are on and its neighbours are redrawn.

The big screen is now a set of full pages you swipe between, and it can start your car with the heat set for the weather.

#### New
- **Swipe between pages.** Home, Today, Week, Weather, Money and News sit side by side. Swipe left or right, or tap a name at the bottom. Tapping a card on Home jumps to its page.
- **News.** Headlines from a news feed, newest first. Tap one to read its summary. It starts with CBC top stories; paste another feed's link in Settings, under Apps.
- **Week page.** Hours and pay by month next to what's coming up.
- **Money page.** Split it and Budget it side by side.
- **Start the car.** A Car page on the big screen (swipe to it, or tap the Car card on Home), and a Car card on the phone, start a Hyundai with Bluelink (Canada). Home it picks 2 to 8 minutes, the inside temperature, defrost, rear window, heated wheel and seat from the weather outside. Snow adds time and defrost.
- **A short car page.** It shows what will happen and the button. Changing this start, your car's settings and past starts each open in the same page, with Back.
- **Change a start before you press (it's used once, then the weather's plan comes back),** and tell Home it once that you like it warmer or want it to run longer.
- The bottom cards on Home show a small arrow instead of "More" so their titles have room next to the new Car card.
- **Locks, fuel and doors.** A page shows whether the car is locked, fuel and range, open doors, trunk or hood, and tire or washer warnings, with Lock and Unlock buttons (Unlock asks twice). Checking doesn't wake the car.
- **Goodnight checks the car.** If the car is unlocked, Goodnight opens the lock page first; if it's locked, it says so.
- **"Start the car?"** On a cold or hot day, a few minutes before you need to leave for a shift, the screen chimes and asks. It never starts the car by itself.
- **Safe by design.** Press and hold to start, at most 3 starts an hour, Stop while it runs, a list of the last starts, and a wrong PIN stops at once so Bluelink doesn't lock it. Your Bluelink sign-in stays on the laptop.

#### Improved
- **Full pages instead of pop-ups.** Settings, shifts, events and a to-do's page now fill the screen, with Back in the corner.
- The screen goes back to Home by itself when it has been left alone.

#### Fixed
- The update and screen scripts are marked as runnable in the repository, so the first update no longer stops with "This copy has changes of its own".

## v1.1.0

The bottom of the big screen is useful now, and the phone screen does more from its first page.

### New
- **Tap for a full page.** The bottom cards each say one thing. Tap one and its page opens; Back, or a tap beside the page, returns to the home screen. Settings, shifts and events open the same way.
- **Everything for today in one place.** Today's to-dos now sit inside the Today panel with your plans, and "All of today" opens a page with the shift, plans, to-dos and weather together. The list card keeps Later and Shopping.
- **Fuller pages.** Each page opens with the key numbers at the top. Today shows your shift, when to leave, what's left to do, the weather through the day and tomorrow. Coming up shows hours, pay and when to leave for every shift, with that day's weather. Split it adds recent expenses, and Budget it adds how each budget is doing.
- **Your calendar.** Paste the link of a shared Apple, Google or Outlook calendar in Settings and its events show on Today and Coming up. Home it only reads it.
- **Coming up.** The next thing on your schedule, and the next two weeks of shifts and events when you tap it. Also on the phone.
- **Next days' weather.** Tomorrow at a glance; tap for four days and the next hours.
- **Live money cards.** Link Split it and Budget it once and the screen shows what you're owed or owe, and what's safe to spend until payday with the bills before it. Company mode still hides them.
- **Edit anything.** To-dos, events and shifts can be changed after saving, on the big screen and the phone. To-dos can move between Today, Later and Shopping.
- **Repeating events.** Every week, month or year: rent, gym, birthdays. Tick one off and it comes back fresh next time.
- **Undo.** Removing a to-do by mistake can be taken back for a few seconds.
- **A warning when the screen is out of date.** If Home it or the weather can't be reached, the top bar says so instead of quietly showing old information.
- **Phone: add a to-do straight from Today,** with plans and to-dos in their own lists.
- **Hours and pay by month.** Tap the hours under the week to see this week, this month, the year so far and each of the last 12 months. Also on the phone, under Shifts. Good for checking a pay stub.
- **Move a shift to another day** when you edit it, instead of removing it and adding it again.
- **A second place for backups.** Set `BACKUP_COPY_DIR` to a USB stick or a synced folder and each day's copy goes there too.
- **More for AI assistants.** They can now rename or move a to-do, change a shift or an event, tick an event off, and read hours by month.

### Improved
- Cards with nothing to show are left out instead of showing an empty box. The TV and PS5 card is gone until it can do something.
- Long to-dos wrap onto a second line instead of being cut off.
- The marker on Today's timeline says NEXT, since it points at what's next.
- The guide no longer says goodnight on the phone.
- **A calmer home screen.** The day rail, the tomorrow chips and the progress bar are gone; Today is one clean list, and the details live on the pages.
- The bottom row is shorter, so Today, the to-do list and the week get more room.
- The leaving-soon checklist fits on one line.
- Settings are in tabs (Screen, Look, Work, Cards, Apps) instead of one long list.
- The same shift can't be added twice by tapping Save again.
- **Past shifts are kept for two years** (they used to go after 60 days, and events after a week), so old hours can be looked up.
- Money cards use plain numbers from Split it and Budget it when those apps send them, so a reworded sentence can't break a card.
- The big screen asks the browser to stay awake, and the screen script now also works on newer Linux desktops (Wayland).
- AI assistants can add repeating events too.
- Tests now run automatically on GitHub for every change.

### Fixed
- **Changing a repeating shift no longer rewrites the past.** The change starts on the day you picked; earlier weeks keep their hours and pay. A skipped day in the past also stays skipped.
- **Updates only take released versions.** Home it used to follow every change on the main branch within 10 minutes. It now waits for a release.
- **A bad update undoes itself.** After restarting, the updater checks that the app answers. If it doesn't, the old version comes back.

### Security
- The keys that link Split it and Budget it stay on the computer and are never sent to a screen.

## v1.0.0

The first version: a home screen for your day, made for an old laptop with a touch screen.

### New
- **Today.** Your shift is the headline, with the time to leave, a rail showing where you are in the day, and what else is on.
- **Shift soon.** In the last stretch before you have to leave, the panel turns into a countdown with a short checklist (keys, lunch, jacket, phone).
- **Shifts.** Add one-off shifts or ones that repeat every week, skip a day, copy last week, and see the week's hours and estimated pay.
- **To-do lists.** Today, Later and Shopping. Things can repeat daily or weekly. Finished ones clear themselves the next day.
- **Events.** Anything with a day and an optional time shows on Today and in the week.
- **Weather** for your town, from Open-Meteo. No account or key needed.
- **Guides.** Luffy or Hancock comment on your day and change mood with it.
- **Follows the clock.** Light by day, dark after sunset, fully dark at night, and a big clock when the screen is left alone.
- **A full-screen app.** Home it opens by itself when the laptop starts and takes over the whole screen, signed in, with its own on-screen keyboard for the touch screen. It only listens on the laptop itself unless you choose to share it.
- **A phone screen** of its own for adding and ticking to-dos, shifts and events on the go. Changes show on the big screen straight away.
- **Updates itself** from GitHub, checks the new version before switching, and reloads the screen.
- **AI assistant connector (MCP).** Connect an assistant like Claude and ask it about your day, or have it add to-dos, shifts and events. It signs in as you, and the screen updates as it works.
- **Company mode.** One tap hides the money cards until the next morning.
- **Every card can be switched off** in Settings, and the others fill the space.

### Security
- Invite-only sign-in, the same as Split it and Budget it. Passwords are hashed, wrong guesses are slowed down, and a new password signs every screen and assistant out.
- Everything is stored on your own computer. The only thing asked of the internet is the weather.

### Not in this version yet
- TV and PS5 controls, lights and plugs (they come through Home Assistant).
- Photos on the idle screen, reading shifts from a calendar link, and phone notifications.
