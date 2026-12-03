# What's new in Home it

## v2.4.1 · December 3, 2026

**A security and bug-fix update.** Every part of Home it was read through and every screen opened. The car and voice do what they say, Home and Away hold, and what Home it keeps on the laptop is locked better. The bedroom screen still has no PIN; it checks for your phone before the things that matter.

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
- **The car sign-in is locked on disk.** Your MyHyundai email, password and PIN were saved as readable text in `data/car.json`. They are now locked with a key that only this computer has (`data/secret.key`), so a copy of the file by itself gives nothing away. The keys to Split it and Budget it in `users.json` are locked the same way. Files from before are changed over the first time this version starts; you don't have to add the car or link the apps again.
- **Sign-ins are kept as fingerprints.** `users.json` held every sign-in cookie as it was, so a copy of that file could sign someone in. It now keeps only a fingerprint (sha256) of each, like Split it and Budget it do. Nobody is signed out by the change.
- **The bedroom screen asks for your phone before more things.** It still has no PIN. Besides starting and unlocking the car, it now also needs your phone on the home Wi-Fi to change the car's sign-in, change which phone counts as yours, make an invite link, or change your password, email or sign-in code. Lights, lists, locking the car and everything else work as before.
- **The bedroom screen link only works on the laptop.** The one-time link from `kiosk-link` keeps a screen signed in for ten years, and it could be opened from anywhere. It now works only on the Home it computer itself.
- **Changing your email needs your password.** An email can reset a password, so adding or changing it now asks for the current password (or a sign-in code), the same as Split it and Budget it.
- **A calendar link can't point at your home network.** A link typed under Settings, Apps is read from the laptop, which sits next to your router and other apps. Links to this computer or the home network are no longer read (set `CAL_PRIVATE=yes` if your calendar really lives there), and the link is checked again at every redirect.
- **"Open signed in" only goes to your own apps.** The one-time sign-in address for Split it or Budget it is now added only to the linked address or the one in `home-it.env`, never to an address typed in Settings.
- **Connecting an assistant shows where the key goes.** The sign-in page for a new assistant now shows the website that will receive the key, and says what the assistant can do: your lists, shifts, events and inbox, and your lights, TV, PS5 and Away mode (never the car). A request that isn't right gets an error page instead of being passed on to another website.
- **Unused assistant keys stop working after 90 days**, and the file that lists them (`oauth.json`) is readable by your user only.
- **Updates come only from the main branch.** The updater installed the newest version tag wherever it was. It now takes the newest tag that is on the main branch and skips any other.
- **Less said to the internet.** `/api/health` tells the outside world only that Home it is up; the version and backup details are for the laptop. Over https, browsers are told to stay on https.
- **"Is your phone home?" now needs a real answer.** The bedroom screen starts the car, and opens the money apps signed in, only while your phone is on the home Wi-Fi. That check could pass for a phone that had left hours ago, because the laptop still remembered it and was only part-way through asking. Now the phone has to actually answer. With the phone asleep this can take a few seconds longer. The passenger's seat uses the same check.
- An assistant's "say a home command" tool still can't touch the car, and now says so for locking and turning off too.
