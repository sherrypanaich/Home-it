# What's new in Home it

## v2.20.0 · December 13, 2026

**Home it reaches your phone, knows your pay rules, and keeps score.**

### New
- **Notifications on your phone.** Turn them on in Settings, Notifications and iPhone, then pick which ones you want: time to leave, start the car (at leave time, always a tap, never on its own), timer and reminder done, car still unlocked at bedtime, lights left on after you left, an urgent Inbox item, one of your apps stopped answering, your week ahead on Sunday evening, and the daily all-fine note while you're away. On an iPhone, add Home it to the Home Screen first. Nothing is sent from a test or a quiet setup.
- **Laptop page.** Disk, temperature, memory, how long it has been on, each app's state and version, and the last backup. A full disk or a hot laptop goes to your Inbox and phone once a day. "Link my apps" (owner, from your phone) connects Split it, Budget it and Drive it in one tap.
- **Backup you can trust.** The newest backup is opened and read back every night at 4:15 AM, so the Laptop page says whether a restore would work, not just that a file exists. Set BACKUP_COPY_DIR to keep a copy off the laptop.
- **Pay that matches your pay stub.** Settings, General, Pay rules: unpaid breaks, overtime after 44 hours a week at time and a half, Ontario public holidays (worked hours at time and a half plus holiday pay), and your pay period (weekly, every 2 weeks, twice a month or monthly). The Pay page shows this period's paid hours, overtime and pay before tax. Works once your pay rate is set.
- **Your next pay in Budget it.** When your shifts or pay rules change, Home it sends your hours to Budget it, which shows the pay it expects on your next payday.
- **Your week.** On Sunday at 6 PM: shifts and hours, the pay they make, bills due and the weather on your work days. Also on Today and the phone.
- **Partner's shifts on Week.** Share your week with someone in Settings, Who lives here; their shifts and events show on your Week in blue.
- **This week's chores on Week**, from Split it, on the day they're due.
- **Bedtime nudge and sleep log.** Once a night, half an hour before lights out: "Lights out by 10:40 for seven and a half hours before tomorrow's alarm." Goodnight to stopping the alarm is logged, and the Sleep page shows the last week. Pick your sleep goal there.
- **Away for days.** After a day away: evening lights at home so it looks lived in (off by default), an all-fine note each evening, and alarms don't ring in an empty room (timers still do).
- **Photos on the idle clock.** Upload photos from your phone; they stay on the laptop and change every few minutes on the day clock. Never at night.
- **Points and streaks.** Points for to-dos ticked, Inbox items finished and alarms stopped without a snooze. Streaks: days your to-do list was cleared, nights in bed by lights out. Today shows one line with the week's points from all four apps; Settings, Home can hide Home it's points.
- **iPhone glance and quick add.** Make a read-only glance key for a Home Screen widget and an add key for the Share Sheet or a Shortcut, in Settings, Notifications and iPhone. Each key does only its one job and can be removed any time.
- **What's new for all your apps** in one place, from Settings, General.
- **New assistant tools:** my_points, points_all_apps, week_ahead, pay_period, sleep_log and laptop_health (all read only).

### Improved
- **Calmer Today.** The big Start car button shows only in the 45 minutes before you leave; the rest of the day it's a small one. Lights that are offline are shown once, not on every tile. Settings, Home turns this off.

### Fixed
- Includes v2.19.1: light schedules no longer turn lights on in an empty house.

## v2.19.1 · December 13, 2026

**Lights stay off in the morning when nobody's home.**

### Fixed
- **Light schedules no longer switch lights on in an empty house.** A schedule that turns lights on (or fades them up for a wake-up) is skipped while Away mode says you're out. Schedules that turn lights off always run.
- **Every schedule run is written to Home it's log**, with its time, what it did and which lights, so a light that comes on by itself can be traced to the schedule that did it.

## v2.19.0 · December 12, 2026

**A darker screen at bedtime.**

### Improved
- **Darker at bedtime when the lights are off.** When the night clock is up and every light and the TV are off, the laptop screen goes lower than the usual night glow (3% of your usual brightness instead of 8%) and the clock itself is darker, so the room stays dark. Turn a light on and it goes back to the night glow; a tap brings the screen right back as always. Settings, Dim the screen turns it all off.

## v2.18.0 · December 11, 2026

**Warmth and Run time work, and the Inbox is messages beside your lists.**

### Improved
- **Inbox.** Messages from your assistants on the left, your lists on the right with a switch between To-do and Shopping (and any list of your own). The number on each is what is left. Tick, change the priority, edit and add right there.
- **Bills stay on Money.** The Inbox no longer repeats the bills panel.
- **One place to add.** The Inbox's own typing box is gone: what you add yourself goes on the To-do list beside the messages.
- **Add an event shows the day you picked.** Beside the form: that day's weather, your shift with when you leave and get home, what is already planned and any bill due. If the time you type lands inside a shift it says so right away ("You are at work at 2:30 PM"). The events coming up sit under it.
- **Money details, Recent in Split it.** Each line is a proper row: what it was and how much, then the day, who paid, your share and the group. It used to show the raw text, like `2026-12-09: "Walmart" $7.44, paid by you…`.
- **Car settings say what a start does right now**, for example “Right now: 6 min to 22°”, under Warmth and Run time.

### Fixed
- **Warmth and Run time in Settings, Car did nothing when tapped.** Cooler / Warmer and Shorter / Longer now save the moment you tap them. They are choices to tap, so no keyboard is needed.

## v2.17.3 · December 11, 2026

**Everyone who owes you, and answers your assistant can read.**

### Fixed
- **Money shows everyone who owes you, biggest first.** Only the first three people Split it named were kept, so the total above them could be more than the people listed under it, and the person who owed you the most could be the one left out. Every person now shows, the biggest amount first, on the Money page and in `money_today`.
- **Your assistant hears the whole answer.** Some assistants, Claude among them, read only the numbers of an answer when it has numbers, and never saw the sentence that came with them (`who_is_home`, `car_report`). The sentence now comes first in the numbers too.
- **The night check knows about tomorrow's shift in the afternoon too.** Asked before 4 PM the day before a noon shift (or late at night before an evening one), it said "No work tomorrow, no alarm", because it only looked 20 hours ahead. It now says "Work tomorrow at 12:00 PM" and the time Wake me for work will set, or offers to set an alarm when that is off.
- **Short before payday reads as short.** When Budget it has more due before payday than is in chequing, Money said "safe to spend · $0.00 a day" under the amount below zero. It now says "short of what is due before Thu Dec 17".

## v2.17.2 · December 11, 2026

**The right hours, the right morning.** Night shifts when the clocks change, "tomorrow" after midnight, and calendar repeats.

### Fixed
- **Hours since payday are right on payday.** On the day your pay came in, "since your last payday" counted the two weeks just paid, and the pay looked about double.
- **A night shift when the clocks change counts the real hours.** A 10 PM to 6 AM shift on the night the clocks go back is 9 hours, and 7 on the night they go forward. It counted 8 both times, so the month's hours and pay were an hour off.
- **"Tomorrow" just after midnight means the morning ahead.** At 12:30 AM, "wake me up tomorrow at 9" set the alarm for the day after, 32 hours away, and Later on an Inbox item hid it for a whole day. Before 4 AM, tomorrow is the coming morning.
- **The night check isn't fooled by an evening alarm.** An 11:30 PM alarm counted as the alarm for a 7 AM shift. Only an alarm close to the work alarm time counts now.
- **Monthly repeats from a shared calendar land on the right day.** "First Thursday" showed on the 1st, "last Friday" on the 30th, and "last day of the month" was missing in November and February.
- **A bill from the Inbox goes when Budget it sees it paid.** A bill Muse sent to the Inbox stayed on the bill list, late, after Budget it saw the payment and moved on to the next one.
- **Rent is on the list before the 1st.** A monthly bill paid this month was hidden until its next due day, so on Dec 29 "what's due", the Money page and "Rent due Friday" on Home left out the rent due Jan 1. The next payment of any bill now shows, the same as a bill every 2 weeks.
- **"Due today" means today, even after midnight.** What is waiting in Split it and Budget it kept its words from when the app last answered, so at 12:20 AM, or all night while Split it was off, your chore read "due today" a day late. It is worded for the day you ask now ("was due Thu Dec 10").
- **One slow answer doesn't empty a list.** When Split it or Budget it answered everything but "what needs me" or the bill list, Home it said "Nothing is waiting" and showed no bills for 5 minutes. What they said last time now stays until they answer again.
- **Money at a glance reads cleanly before Budget it knows your pay.** Your assistant got "Budget it:  (budget it hasn’t spotted a paycheque yet (…).)." It now gets the sentence as Budget it wrote it.
- **Next month's bill comes back after you paid this month's.** When Muse sent January's Rogers bill under the same key as December's, which you had marked paid, it stayed paid: it was on no bill list and not in "what's due". A later due day now brings it back open, as the next bill.
- **Your assistant sees your shared calendar.** "What's on today" and the assistant's day said "No events today", and its list of what is coming up said "Nothing coming up", while Today showed dinner from the linked calendar. Both read it now, and the list names public holidays too.
- **Every shift of the day.** With two shifts on one day the assistant's day only named the first, and at 12:30 AM, still at last night's shift, it didn't mention today's at all. It now says "Later today" for the rest, and every shift tomorrow.
- **Hours worked so far include today's.** At 8 PM, hours by month left out the 7 to 3 shift you finished that afternoon, so it disagreed with the hours toward your next pay. A shift that has ended counts now.
- **An Inbox item sent twice is one.** When an assistant sent "Reply to Maya" again without its own key (a retry after a slow answer), it showed twice, and snoozing it then asked "which one". The second one is now left out, and the assistant is told.

## v2.17.1 · December 10, 2026

**Bills every 2 weeks stay on the list after you pay one.** Your car loan, paid December 7, disappeared from the bills panel, and the December 21 payment with it.

### Improved
- **No more “Shopping is over budget” in Needs you.** There is nothing to do about it: the overspend carries over to next month by itself. The Money page and Budget it still show how each budget is doing.

### Fixed
- **Bills every 2 weeks or every week.** For the first days after one is paid, Budget it says “just paid, next Dec 21”. Home it read that as the whole bill being paid and hid it from the Money page, Inbox, Today, Jarvis (“what bills are due”) and the assistant’s `whats_due` and `money_today`. The next payment now shows, with its own day and amount. Monthly and yearly bills work as before: paid this month means done for the month.
- A screen test that failed every Thursday (the sample day’s events took the place of tomorrow’s shift). Because the laptop runs the tests before it installs an update, it could have held an update back on a Thursday.

## v2.17.0 · December 8, 2026

**Talk to Home it through Alexa.** Your Echo can now run your home, read your bank balances and start the car: “Alexa, ask Home it to turn off the lights”, “Alexa, ask Home it how much I have”, “Alexa, ask Home it to start my car”.

### New
- **Alexa.** A private Alexa skill that only your Amazon account can use. Anything Jarvis understands works after “Alexa, ask Home it …”: lights, the TV, the PS5, timers, alarms, lists, the weather, your shifts and your bills. With an Alexa routine you can drop the “ask Home it” part, so “Alexa, start my car” works too. It costs nothing and needs no Amazon server: Amazon calls Home it straight through your tunnel address. Set it up under Settings, Assistant, Alexa (the steps are in alexa/README.md).
- **Your balances by voice.** “How much do I have” reads each account from Budget it: chequing and savings first, then what you owe on cards.
- **All four apps through Alexa.** Budget it: safe to spend, budgets, bills. Split it: who owes whom, and “split 40 dollars for groceries” (read back first, added only on a yes). Drive it: this week's pay, hours, kilometres and pay per hour, and “is 14 dollars for 8 kilometres worth it”. Home it: to-dos (“add milk to my list”), reminders, your day, the house.
- **Drive it is linked to Home it** by `./apps link`, so Home it can ask it about your driving (new `link-drive` command).
- **Starting the car from Alexa.** The car warms up with the same weather plan as the Start button, and the Car page shows it came from Alexa.
- **Plain phrases, no routines.** Your lights (one per room), saved scenes, TV, PS5 and car can show up in the Alexa app as devices, so “Alexa, turn off the lights”, “Alexa, set the bedroom lights to 30 percent”, “Alexa, turn on Movie” and “Alexa, turn on the car” work as they are. It takes a free AWS account and one small file, set up once (alexa/README.md). “Turn on the car” asks “Are you sure?” first.

### Security
- Every Alexa request must be signed by Amazon for your own skill and be less than 150 seconds old. Anything else gets nothing.
- A new Alexa only hears a link code until you type that code into Home it while signed in.
- **Your phone, or your voice code.** Starting the car and money answers go ahead while your phone is on the home Wi-Fi. When it isn't, “Alexa, ask Home it …” asks your 4-number voice code first, and plain “Alexa, turn on the car” doesn't start it. The code counts for one conversation, and after 5 wrong codes Alexa waits 15 minutes. Locking the car and turning it off need no code. Unlocking by voice is still never possible.
- Alexa's devices sign in once with your Home it name and password, through a fixed Alexa app that only sends people back to Amazon's own addresses. That sign-in only works for Alexa, never for the assistant tools, and the Lambda also needs its own key.
- The voice code is kept scrambled, and Home it keeps only a scrambled form of your Amazon ID. Alexa settings can't be changed from the bedroom screen unless your phone is home.

## v2.16.0 · December 8, 2026

**Your shift at a glance, and the time on every page.** While you are at work the bedside screen shows how far through the shift you are, and you no longer go back to Today to see the clock.

### New
- **At work, at a glance.** During a shift the card on Today shows a bar of how far through it you are, with when you started, how long you have worked and when you will be home. It used to show one number and a lot of empty space.
- **The time on every page.** Room, Money, Inbox, Week and the pages behind them carry the clock in the side rail.
- **Add a shift from Today.** On a day with nothing booked, the Day off card has an Add a shift button, so a new shift is one tap away instead of three.
- **A timer set by voice shows its countdown.** After "Jarvis, set a timer for ten minutes" a pill on Today counts down beside the weather warning, the same way the tapped kitchen timer does. It goes with the voice timer fix in v2.15.1, which makes that timer ring.

### Improved
- **Now, not Next.** A shift you are in the middle of is marked Now in the day's list.
- **Pages start the same way.** Room and Money lead with their title in the same place as Inbox and Week. Money says how fresh its numbers are right under the title.
- **Pop-ups end the same way.** The Timer has Close beside Start, the same as Sleep sound, and its minutes sit in two even rows. The White choices for a light sit in one even row.
- **Hours and pay without the zeros.** A week with no shifts says "No shifts" instead of "0 h" and "$0".
- **Off when I leave fits two lines.** The note under it is shorter, so it no longer wraps to three lines beside the switch.
- **Settings names in full.** The list of settings on the bedside screen no longer cuts off "Alarms and reminders".
- **Settings line up.** On General, the two columns start on the same line. On Car, "Warmth" and "Run time" are short labels with one note under them, and the car is named once ("2022 Kona", not "2022 Kona Kona").
- **Settings rows breathe.** Rows with a two-line note (Home and night, Routines, Alarms) have a little space above and below, so the words no longer touch the lines between them. The "Wakes at" time box sits at the right edge, under "Goes dark at".
- **A wake-up light on one line.** Its row reads "6:40 AM · Wake-up light", with how long it fades, which lights and which days underneath.
- **Days in two even rows.** On Add an event, the six day choices sit three and three, so "Pick a day" is no longer alone on a second line.
- **Ten colours in two even rows.** The colour dots in Colour and timer sit five and five, not seven and three.
- **Forget sits beside Save.** For your partner's phone and the passenger seat, the Forget button used to float over the Save button. The two now share one line, Save on the right, and the card needs no scrolling. Further down a Settings column, a card's last button stays in its place instead of covering the text above it.

### Fixed
- **A big Safe to spend stays in its card.** From ten thousand dollars up, the figure on Money ran off the right edge of its amber card. It now steps its size down to fit.
- **Hide amounts hides every amount.** With Hide amounts on, a few amounts still showed: the "a day" line under Safe to spend, the lines under Recent in Split it, the amount on an Inbox bill, and your pay on Week and on Hours and pay. They are dots now, and Hours and pay shows hours only. Your hourly rate no longer shows in that page's heading while you have company.
- **The count on a tab is easy to spot.** On the phone's Today tab and on Inbox, the amber count sat on top of the amber picture and the two melted into one blob. The count is now the same red dot as in Split it, Budget it and Drive it, at the corner of the picture.
- **Sign-in links you can read.** On the join page the "sign in" link was the browser's blue, hard to read on the dark card. Links on the sign-in and join pages now use the app's own colours, the same as Split it, Budget it and Drive it.

## v2.15.1 · December 8, 2026

**"Start the car at 7" no longer starts it now.** Things said for later are not done right away, alarms and questions that name a day mean that day, times like "twenty past seven" are heard right, and a day that isn't on the calendar can't be saved.

### Fixed
- **Said for later, not done now.** "Start the car at 7", "turn the TV on in 5 minutes", "I'm leaving in ten minutes" and "I'm going to bed at 11" were all done the moment they were heard. "Turn on the lights at 6 pm" set the lights to 10%, because the 6 was read as a brightness. Home it can't do these later yet, so it now says so ("I can't do that for later yet") instead of doing the wrong thing. "Lights off at 11" and "TV off in 5 minutes" get the same answer instead of "Sorry, I didn't catch that". "Lights off in 10 minutes", alarms, reminders and timers work as before, and "lights at 50" is still a brightness.
- **Another day, or "later", is not now either.** "Start the car tomorrow morning", "turn off the TV later", "lights off tomorrow" and "I'm leaving tomorrow" were done right away too. They get the same answer. "See you tomorrow" is still just a goodbye.
- **An alarm for other days is a morning alarm.** "Wake me up at 6:30 every weekday", said in the afternoon, rang at 6:30 PM on weekdays, because 6:30 PM was the next 6:30 after you spoke. An alarm that repeats or is for another day is now a morning one unless you say PM, and 12 is noon. A reminder for another day is in the daytime: "remind me at 5 tomorrow" is 5 PM, not 5 in the morning. For today nothing changed: it is still whichever comes first.
- **"On Monday" is this Monday, once.** "Set an alarm for 7 on Monday" repeated every Monday, and "wake me at 7 next Monday" lost the day and rang the same evening. One day said once is now that day only. "On Mondays" and "every Monday" still repeat.
- **"Do I work on Monday?" is about Monday.** Questions with a weekday ("am I working Saturday", "what's on this Friday") were answered about today. They now give that day's shift and events. "What's the weather on Friday" gives Friday's forecast instead of the weather right now.
- **"All the lights except the bedroom" leaves the bedroom alone.** It did the opposite: the one room you named went off and the rest stayed on. "Lights off but leave the kitchen on" works the same way, and "lights off in the kitchen and on in the bedroom" does each room its own way. "Turn everything off except the bedroom lights" can't leave one thing out yet, and says so instead of switching the bedroom off with the rest. "Less light" dims (it switched the lights on), and "lights 0 percent" is off.
- **"Is the TV on?" gets an answer.** It switched the TV on. Home it now says whether the TV (or the PS5) is on. "Turn the TV off when this episode ends", "lights off when I leave" and "play music in 10 minutes" were done right away; they get the same "I can't do that for later yet" as the rest.
- **Shifts by voice.** "Add a shift tomorrow 9 to 5" became a to-do with that name, and "I work Friday from 2 to 10" read today out. Home it can't change shifts by voice yet, and says so. "How many hours do I work this week" now gives the week's hours, and "what's on today" gives the day instead of reading the To-do list.
- **"A hundred and twenty" is 120.** Numbers over 99 said in words came out in pieces: "I spent a hundred and twenty on shoes" asked to save $100.20, "set a timer for a hundred and twenty minutes" set 20 minutes, and "two hundred" was not understood at all. Hundreds and thousands are now read whole.
- **"Can I afford 300?"** asks Budget it and says the answer: yes, yes but tight, or not without going below zero, with the lowest point and its day. ("Can I afford a 200 dollar jacket" used to get the weather, for the jacket.)
- **"Twenty past seven" is 7:20.** Minutes said before or after the hour were read as the hour: "set an alarm for twenty past seven" rang at 8 PM, "ten to eight" at 10:00 and "five to nine" at 5:00. They are now 7:20, 7:50 and 8:55, "seven oh five" is 7:05, and "a quarter to one" is 12:45.
- **A reminder keeps its own numbers.** "Remind me to take 2 pills at 8" was saved as "take pills", and "check gate 7 at noon" as "check gate at". Only the time is taken out now. A time said in words ("at half past four") no longer leaves "at" behind.
- **Taking something off a list ticks it off.** "Remove milk from the shopping list" and "take eggs off my list" read the whole list out. They now tick the item off, and so do "cross off milk" and "I bought milk". "Clear the shopping list" and "move milk to groceries" can't be done by voice yet, and Home it says so. "Add tent to the camping list" with no such list says there is no list called that, instead of adding "tent to the camping list" to Today.
- **"We're out of milk" goes on the shopping list**, like "we need more coffee" and "running low on dish soap". "Don't forget to call mom" is a to-do.
- **Timers.** "A quarter of an hour" was a whole hour. "Add 5 minutes to the timer" threw the running timer away for a new 5-minute one, and "pause the timer" asked "For how long?". Home it can't add time or pause yet, so it says so and leaves the timer running.
- **Two things in one breath.** "Turn off the lights and lock the car" only locked the car, and "turn off the lights, lock the car and set an alarm for 7" cancelled an alarm and did nothing else. Each part is now done, whatever it is about: lights, TV, PS5, car, music, alarms, timers. "Play Florence and the Machine" and "remind me to call mom and dad" are still one thing.
- **A timer set together with something else starts.** "Set a timer for 10 minutes and turn on the kitchen lights" said "Timer for 10 minutes", but no timer ran on the screen. The same went for "goodnight and set an alarm for 7": the screen didn't go dark.
- **"Yeah, do it" is a yes.** "Yes go ahead", "ok do it" and "please do" were not understood, so a question that was waiting ("Start the car?") was dropped. "Nah", "wait, no", "cancel that", "scratch that" and "not now" are heard too, and "stop it" pauses the music like "stop" does.
- **"Stop turning off the lights" doesn't turn them off.** And "would you mind dimming the lights" dims them: "dimming" and "dimmed" used to switch them on at full.
- **Two alarms in one sentence.** "Set an alarm for 7 and 7:30" set only the second one, and "set an alarm for 12 and 1" set one alarm and put the lights at 10 percent. Each time now gets its alarm.
- **"Change my alarm to 8" moves the alarm.** It used to add a second one beside the old one. With one alarm of your own, that alarm moves, and keeps its days, its music and its half of the day (a 7 AM alarm moved "to 7:30" stays a morning alarm). With several, a new one is set and Home it says the others are still there.
- **"Snooze for 10 minutes" snoozes for 10.** It was always 9, whatever was said.
- **"Remind me tomorrow morning to take out the trash"** asks "What time tomorrow morning?" and keeps the day. The reminder used to be called "tomorrow morning to take out the trash", and "remind me to call mom tomorrow" became a to-do for today called "call mom tomorrow".
- **The car: what Home it can't reach.** "Flash the lights on the car" asked "Start the car?". The horn, the lights, the trunk and the windows now get "I can only start, stop and lock the car". "Preheat the car" and "defrost the car" ask to start it, and "how much gas do I have", "what's my range" and "what's the odometer" open the Car page.
- **Events are not to-dos.** "Add a meeting tomorrow at 10" became a to-do called "a meeting tomorrow at 10", and "schedule a dentist appointment for Friday at 3" read today out. Home it can't add events by voice yet, and says so.
- **"When is sunset?"** gets today's sunset, and "what time does the sun rise" the sunrise (it used to say the time now). "Turn on the lights at sunset" is for later, not the Sunset scene right away.
- **"Volume 20"** sets the music's volume when music is playing. For the TV, which can only go up or down, Home it says so. Both used to open the Devices page without a word.
- **Music for later.** "Stop the music in 30 minutes" was not understood, and "stop the rain sounds in 20 minutes" was read as a question about the weather. Both now get the "not for later yet" answer.
- **"What are my chores?"** and "whose turn is it to take out the trash?" are answered from Split it: whose turn it is and when it is due. They were not understood before.
- **"Did Alex pay me?" is a question.** It was taken as a chore called "alex pay me" that you had done. "Alex paid me 50" and "I paid Alex 50" say that payments between people are recorded in Split it, not by voice.
- **"Add 15 dollars for coffee"** asks whether it is shared or cash, like "I spent 15 on coffee". It used to become a to-do called "15 dollars for coffee". "Is rent paid?" and "when's rent due?" read your bills.
- Bills further out are said as "Sunday the 13th" (it was "Sunday the 13").
- **$1,650.00 for assistants too.** Bills and Inbox amounts read to an assistant lost the comma over a thousand dollars ("$1650.00").
- **February 30 is not a day.** An event, a shift or a bill's due day on a day that doesn't exist (February 30, April 31) was saved and listed as "Tuesday, Feb 30". It is now refused, from the screen and from your assistant. Snoozing an Inbox item until such a day is refused too, instead of quietly meaning two days later.
- **Copy last week doesn't double a day.** Copying last week's shifts skipped a day only when a one-off shift was already there. A repeating shift at the same time now counts too.
- **A timer set by voice rings.** With the home screen open, "set a timer for ten minutes" was answered and then nothing counted down or rang, and "how long is left on the timer" got no answer. The timer is now kept by Home it itself: it rings on the laptop and on every open screen like an alarm, a new timer takes over from the old one, and "how long is left" says "About 7 minutes left on the timer". A timer asked for by an assistant runs too.
- **Timers in seconds.** "Set a timer for 90 seconds" was rounded to 2 minutes and "30 seconds" to a whole minute. They now ring after 90 and 30 seconds.
- **Assistants hear both halves.** When an assistant sent "lock the car and turn off the lights", the lights went off but the answer was only that the car can't be locked from there. The answer now says both.
- **The same alarm twice is one alarm.** "Set an alarm for 7" said twice, or heard twice, set two alarms that rang one after the other. The second time Home it now says "You already have an alarm for 7 AM". The same reminder said twice is one reminder.
- **Said twice, on the list once.** "Add eggs to shopping" said twice, or heard twice, left two eggs on the list. The second time Home it says "eggs is already on Shopping". The same goes for a to-do or an event an assistant sends twice.
- **"Am I working now?" is about now.** In the middle of a shift it answered with the shift after this one ("You work Thursday, 9 AM to 5 PM", meaning next week). It now says "You're at work until 4 AM", or "Not right now" and when work is next. "Do I work today?" after the shift says you worked today. A shift a week or more away is said as "next Thursday, January 7".
- **"What's the date tomorrow?" is tomorrow's.** It gave today's date, and "what day is tomorrow" read out tomorrow's shifts instead of the day. "What's the date on Friday" gives Friday's.
- **More questions about work are answered.** "What time do I finish?" said the time now, "do I work this weekend?" answered about today, and "how long is my shift?", "when is my next day off?" and "is today a holiday?" read the whole day out or were not understood. Each now gets its own answer: "You finish at 5 PM", "No work this weekend", "8 hours today, 9 AM to 5 PM", "Your next day off is tomorrow", "The next holiday is Family Day, Monday, February 15". "What do I have this week?" opens the Week page.
- **Money questions get their own answers.** "Who owes me money?", "how much does Alex owe me?", "am I over budget?", "how much is left in my grocery budget?" and "how much did I spend on groceries?" all got the same two totals. They are now answered from Split it and Budget it: "Alex owes you $40.00", "Groceries: $144.27 spent of $300.00, $155.73 left", "You've spent $2,301.07 this month". "Did I get paid?" says when the last pay came in (it was taken for a chore). A late bill is said as "is late", not "due late".
- **Lists by voice, the way you say it.** "We need milk" puts milk on Shopping. "What do we need?" and "what do I need to buy?" read the shopping list. "Is milk on the list?" gets a yes or a no. "Make a new list called Costco" makes the list (it used to add "a list called costco" to your to-dos). "Remember to call the dentist" is a to-do, like "don’t forget to". And a new to-do is "added to your to-do list": the answer still called that list Today.
- **The calendar by voice.** "When is my dentist appointment?" and "what time is the dentist?" find the event ("Dentist is on Thursday at 3:30 PM"); the second used to say the time now. "When is my next appointment?" and "what’s on my calendar?" say the next event. "What’s on my calendar today?" reads the day (it read out the to-do list).
- **More ways to ask about the weather.** "What’s the high today?", "what’s the low tonight?", "is it nice out?" and "weekly forecast" are answered from the weather. "What needs me?" and "anything urgent?" read the Inbox.
- **Music, the way you say it.** "Play something else" skips to the next song (it searched Spotify for a song called "something else"), "play it again" starts the song over, "add this to my playlist" saves it to your Liked Songs (it became a to-do), "play music in the kitchen" plays music, "play Spotify on the laptop" plays there instead of opening the TV’s app, and "turn it down a bit" is understood.
- **Reminders.** "Remind me in 2 days", "next week", "on the 15th", "every hour" or "when I get home" can’t be kept yet, and Home it now says so with an example that works (it asked "What time?" and named the reminder "in 2 days to water the plants"). "Remind me at 3" asks what about. "Remind me in 90 seconds" is 90 seconds. "What time is my reminder?" reads your reminders (it said the time now), and "remind me again in 10 minutes" snoozes the one that just rang (it made a reminder called "again").
- **Two rooms in one go.** "Kitchen and bedroom lights off", "lights off in the kitchen and bedroom" and "dim the kitchen and bedroom to 30" change both rooms. Only the last room named was changed. "Lights to minimum" sets the lowest brightness (it just switched them on).
- **"Wake me up an hour before my shift"** sets the alarm that long before your next shift starts ("Alarm set for 8 AM tomorrow, 1 hour before your 9 AM shift"). It used to set an alarm for an hour from now. "Skip tomorrow’s alarm" and "don’t wake me tomorrow" cancel tomorrow’s alarm (one read the alarms out, the other was taken for a plain no), and "nap for 20 minutes" sets an alarm.
- **A question is answered, never acted on.** "Is the kitchen light off?" turned the kitchen light off, "why are the lights on?" turned them all on, "is Spotify on the TV?" switched the TV on, and "what happens if I say goodnight?" ran the whole goodnight. "When does my alarm go off?" turned the alarm off, "is away mode on?" switched it on, "what is company mode?" hid your money and "did I turn everything off?" turned everything off. Questions about the lights, the TV, alarms, the timer, the music, away mode and company mode now get an answer, about the room or the light you asked about, and nothing is switched.
- **A long timer keeps its length.** "Set a timer for 4 hours" became a 3 hour timer without a word. A timer can now run for up to a day, and past that Home it says so.
- **A repeating alarm keeps its time when the clocks change.** An alarm for 2:30 every night, set on the night the clocks go forward, rang at 3:30 that night (there is no 2:30) and then at 3:30 for good. It now goes back to 2:30 the next night.
- **A year that is a slip of the finger.** An event or a shift in 2062 or 0206 was saved where nobody would see it, and an assistant was told only "Added on Wednesday, Dec 6". A year before 2000 or more than five years ahead is now refused, and an event in another year is said with its year.
- **"False" means no.** When an assistant sent a yes or no as the word "false", it counted as yes: asked to mark you home, Home it switched Away on and turned everything off. The words "true" and "false" are now read as meant, and anything else is refused.
- **"Go home" opens the home screen.** "Show home" was answered with nothing, and "go to the home screen" was not understood. "Open settings", "show my pay" and "show the calendar" open those pages, and "show the timer" says how long is left.
- **"Honk the horn", "open the trunk".** Car things said without the word car got "I didn't catch that". They now get the same answer as with it: Home it can only start, stop and lock the car.
- **Two shifts at once.** When an assistant added a shift that ran into one already there (the Thursday shift moved from 9 to 12, added instead of changed), both stayed, and the week's hours and pay counted the overlap twice. An overlapping shift is now refused, with what to do instead, also when it runs into a night shift from the day before.
- **Times as they are written on a schedule.** An assistant can send 2pm, 2:30 PM, noon or midnight for a shift, an event or a to-do, not only 14:00.

## v2.15.0 · December 6, 2026

**More at a glance on the bedside screen.** Money, Weather, the Inbox and the Car page each show a little more without a tap, and nothing new to learn.

### Improved
- **Money: what the next week takes.** The Safe to spend card now carries two small tiles: what is due in the next 7 days and how many bills that is, and the very next bill with its day. Coming up ends with a total line (how many bills, and what they add up to), and each bill's day is short ("Wed, Dec 9") so a row stays on two lines. When the card is full it says how many more are in Budget it instead of cutting a row in half.
- **Weather: the whole week without scrolling.** The next six days sit side by side with the sky, the high and low and the chance of rain or snow. High, low, sunrise and sunset are four even readings under the temperature.
- **Inbox: one line for the details.** Each item shows what it is about, then one line with its priority, day, amount and who sent it. A late one turns red.
- **Week: the weather, the hours, the days off.** From today on, each day shows its forecast beside the date. Each shift says how long it is, a day with nothing in it says Day off, and events from your calendar read the same as your own.
- **Car: what the next start will do.** Above Start car is one line: how long it warms up, to what temperature, and whether the defrost, wheel and seat come on.
- **Pop-ups end the same way.** A pop-up with one button (Done on the TV, Start on the kitchen timer) gives it the whole width, like the others. The small links at the top of a Today card ("4 things", "2 of 10") and the weather warning are easier to hit with a finger.
- **On the phone: Lock has room.** The Lock button beside Start car ran into its own edge. It now takes the room its word needs and Start car takes the rest. On the phone's settings page, the PIN box and its switch each have their own line and some air, and Sign out is no longer underlined.

### Fixed
- Sunrise and sunset on the Weather page no longer wrap in the wrong order.
- Screen readers now read the name of a Split it or Budget it item under Needs you.
- The glow around Safe to spend and around a light that is on was cut off at the sides, so it only showed underneath. It now shows on every side.

## v2.14.1 · December 6, 2026

**“Don’t” means don’t.** A pass over what Jarvis does with a sentence, what assistants can send, and how the apps are linked.

### Fixed
- **“Don’t unlock the car” no longer unlocks it.** Any “don’t”, “do not” or “never” in a sentence about the car is now a no, whatever comes after it. Before, only “don’t start” was caught. “Don’t forget to lock the car” still locks it.
- **“Don’t turn off the lights” leaves them on.** The same goes for the TV, an alarm (“don’t wake me up at 7” used to set one), a timer and “please don’t turn everything off”. A sentence that starts with “don’t”, “do not”, “never” or “I don’t want” is now a no, and so is one with the “not” right before the doing word: “can you not turn off the lights”, “let’s not turn on the TV”, “I’m not going to bed”. “Don’t forget to turn off the lights” still turns them off, and a to-do that has “don’t” in it is still added.
- **“Turn off the TV in 5 minutes” no longer turns it off right away.** The same goes for “lights off at 11” and “everything off in an hour”: Jarvis can only do these now, so it says it didn’t get that instead of doing it at the wrong time. “Lights off in 10 minutes” works as before.
- **“Not a good night” is not Goodnight.**
- **Assistants can’t file nonsense.** A title sent in the wrong shape was saved in the Inbox as “[object Object]”, and a word where minutes belong gave “off in NaN min”. Now the assistant is told what is wrong and nothing is saved.
- **Linking the apps links Drive it to Budget it too.** `./apps link` gave Drive it the car’s odometer but never the bank, so pay and car costs did not come in until someone linked it by hand.
- **Drive it is part of `./apps`.** When Drive it is on the same computer, `./apps status`, `start`, `stop` and `update` now include it. It used to be left out of all four.

### Security
- `./apps link` sends Drive it its keys on standard input, like the other apps, instead of on the command line.

## v2.14.0 · December 6, 2026

**Swipe, type and see your money at a glance on the bedside screen.** Lists scroll with your finger, a small keyboard comes up when you tap a typing box with the laptop folded, and the Money screen shows budgets as bars.

### New
- **A small keyboard on the screen.** Tap any typing box and a compact keyboard comes up at the bottom middle of the screen, about half the width it used to be, so the page stays in view around it. It is now on by itself. Type on the laptop's own keyboard and it goes away until the next typing box. Settings, Home and night, Keyboard on the screen turns it off.
- **Budgets as bars.** Budgets this month starts with the whole month by name ("December", not "2026-12"): what's left, a bar, and how much a day that leaves. Under it, each budget has its own bar with what's left (or how much over) on the right, and spent of the limit under it. Budgets that are over or nearly used up come first, with their own icon. The rest are one tap away in Details, which shows them the same way.

### Improved
- **Bills read cleanly.** A bill sent as "Rogers bill $56.50 auto-pays Dec 14" shows as "Rogers", with "auto-pays" beside the date; the amount and the date already have their own places. Each bill gets an icon for what it is (phone, internet, rent, loan, hydro, streaming, music, car) instead of the same receipt for all, and a bill due today or tomorrow stands out.
- **A thin scroll line instead of the grey bar.** The browser's grey bar with arrows is gone from the bedside screen. A thin rounded line in the screen's own colours shows where you are in a list.

### Fixed
- **Lists didn't scroll with a finger.** In Settings (Alarms, Car, Voice and others) and on the Inbox, a swipe did nothing and the only way down was dragging the scroll bar. A card inside a scrolling column caught the swipe and kept it, even with nothing of its own to scroll. Swiping now moves every list on every page.
- **A drag scrolls too.** Where the browser takes a finger for a mouse, a drag on a list now moves it like a swipe, glides a little when you let go, and never counts as a tap on the button it started on.
- **Lists keep their place.** Every list stays where you scrolled it when the screen updates (each minute, and when news comes in), and the screen waits until your finger is off before it redraws.

## v2.13.1 · December 6, 2026

**No defrost just below freezing.** Start car only turns on the defrosters when it is colder than -3°, or for snow and ice.

### Changed
- **Defrost waits for below -3°.** Mornings between -3° and 5° get heat, the heated wheel and your seat, but no front or rear defrost. A morning like December 6 (0.7°, feeling like -3.4°, after a night at -0.4°) now gets 6 minutes at 24° without the defrosters.
- **Frost after a cold night counts only below -3°.** A night at -1° or -2° no longer turns on the defrosters the next morning; a night below -3° still does.
- **Rain and fog never turn on defrost on their own.** Freezing rain, freezing drizzle and snow still do, at any temperature.

## v2.13.0 · December 6, 2026

**Voice that hears you.** The laptop's own log showed why voice kept getting it wrong: “Jar” was written down as Jeff, John or Jenna and the command was thrown away, Home it answered its own voice, the microphone was turned up so far that words arrived distorted, and the TV kept talking over you. All four are fixed.

### New
- **The wake word is “Jarvis”.** One word, said in one breath: “Jarvis, lights off”. “Hey Jarvis” works too and has its own listener, but you never need the “Hey”. A one-syllable word like Jar can't be told from Jeff or John by the speech engine; Jarvis is a word it knows well, and near misses (Jervis, Javis, Travis) still count. Your home moves to Jarvis once, by itself. Jar is still in Settings, Voice if you want it back.
- **The TV is muted the moment it hears the wake word,** and the sound comes back when Home it has its answer (or after 20 seconds, whatever happens). It used to go down six steps, one press at a time, and only if Home it already knew the TV was on. Say “Jarvis” with nothing after it and the TV still comes back. Settings, Voice, Mute the TV turns it off.

### Fixed
- **Home it no longer answers itself.** After anything but a question, the microphone was open again a third of a second later, while Home it was still talking. Its own “Sorry, I didn't catch that” came back in as a new command, more than ten times in a row once, and turned the lights on. The microphone's sound is now thrown away until it has finished speaking, and a wake word heard while it talks (answers, alarms, reminders) is ignored.
- **“Hey Jarvis” commands were all thrown away.** Its listener heard the wake word, but the app then looked for the wake word again in what came after it, never found it, and ignored the command.
- **The microphone is at a normal level.** It was at 150% with up to 8 times more added on top, which distorted speech (“turn off the TV” was heard as “louder”). Voice now sets it to 100% when it starts and turns quiet speech up 3 times at most.
- **Silence never becomes a command.** When nobody spoke after the wake word, the speech engine made words up out of the quiet; “5.48.8.5.45.N” once became a 5:48 AM alarm. Quiet no longer reaches it, and a string of numbers is not a time.
- **Voice training no longer saves new wake words.** It had saved “jum”, “jarl”, “jarp” and “jav” as ways to say Jar, some of them from Home it's own voice. Those are removed (your other words stay), and training now only learns words for things and actions.
- **A quieter log.** The speech model no longer complains every five minutes about spellings it doesn't know.

For anyone running their own: `VOICE_MIC_VOLUME`, `VOICE_GAIN_MOST` and `VOICE_WAKE_LEVEL` in home-it.env change the microphone level, the most speech is turned up, and how sure the “Hey Jarvis” listener must be.

## v2.12.1 · December 5, 2026

**Plain names, nothing overlapping.** Bills read the way you’d say them instead of the way your bank prints them, and nothing on the bedroom screen is cut short or runs into the row below.

### Improved
- **Plain bill names.** A bill your bank calls “NETFLIX.COM 866-579-7172 ON” reads **Netflix** on Money, in the Inbox’s Bills coming up and for your assistant. A name you typed is left alone.
- **What needs you shows in full on Today.** A long one takes a second line instead of stopping after a few words.
- A long name on Money or in a list wraps onto a second line and stops there.

### Fixed
- **Bills coming up no longer run into each other** when a name takes two lines.
- **Tapping a Needs-you row from Split it or Budget it on Today opens that app.** It did nothing before.
- The small dots between details no longer hang at the end of a line: “7:00 PM · Family” wraps as whole pieces.
- “Split it, Budget it” under Apps in the More menu shows in full.

## v2.12.0 · December 5, 2026

**A new look, and your other apps by voice.** Home it now matches Budget it, Split it and Drive it: one glowing card for the number you open a page for, a light or dark phone screen your choice, and Today always fits the screen. Tell Jar what you spent or which chore you did, ask when you get paid, and hear about it when Split it or Budget it stops working.

### New
- **Add money by voice.** “Jar, split 40 dollars for groceries” adds it to Split it (Jar asks which group when you have more than one), and “Jar, I spent 12 dollars cash on lunch” adds it to Budget it. “I spent 30 on takeout” asks: split or cash? Jar always reads it back first (“Add 40 dollars for groceries to Split it, shared in House? Say yes or no.”) and only a yes sends it. It works on the laptop only, like all voice commands, never while your partner is home or in company mode, and needs your PIN when the screen is locked.
- **Chores by voice.** “Jar, I did the dishes” or “mark the recycling done” finds that chore in Split it, asks first, then passes the turn on (“Marked Dishes done. Mo’s turn next”). Not a chore? A to-do with that name is ticked off instead.
- **When do I get paid?** Jar says your next payday and your usual pay (from Budget it), the hours you’ve worked since the last payday and the ones still on your schedule, and what that comes to at your hourly rate before tax. Assistants get the same in `money_today`.
- **A heads-up when an app stops working.** If Split it or Budget it stops accepting Home it’s key (after a password reset there, for example), your Inbox says so right away with how to link it again. If one stops answering for 15 minutes, your Inbox says that too. Both go away by themselves once the app answers again.

### Improved
- **Money: Safe to spend is a glowing amber card,** with Owed to you underneath it. When you’re over, the card turns soft red instead.
- **Phone lists are easier to read.** A to-do’s title gets the full width, and its tag and time sit on a quiet line under it instead of squeezing the title into three short lines.
- **A light phone screen.** This phone, Look: Auto, Day or Night, kept on each phone. Auto is light by day and dark in the evening like before; Day keeps the phone light even at night. The bedroom screen keeps its own setting.
- **The same tab bar as Budget it, Split it and Drive it** on the two-tab phone: the same size, icons and labels, with the current page filled in.
- **Today shows what’s still ahead.** By the afternoon, the morning’s gym and dentist no longer push your shift down to “2 more later”. What’s next comes first, with “2 earlier today” under it.
- **At night, Today looks ahead to tomorrow.** From 6 PM, once nothing is left today, the bedside card shows tomorrow instead: “Tomorrow · Work shift 2:00 PM · Leave 1:35 PM · until 10:00 PM”, with “Nothing left today” under it, so the one thing you want to see from bed is right there.
- **Late to-dos show late.** A to-do whose time has passed (“Email the landlord, 12:00 PM”) turns red, like Needs you does.
- **Money lines up.** Coming up shows the cents on every bill ($55.00 beside $16.49), and an over budget reads “$15 over”, not “$15 OVER”.
- **Shared files stay the same.** The files Home it shares with Split it and Budget it (links.js and the Your apps button) are listed in shared-files.json, and a test fails when one changes here without the others. `node tools/shared-files.js check` compares them with the apps next to it.

### Fixed
- **Today fits on a busy afternoon.** With a leave card, a weather warning and a light still on, the bottom of Today ran off the screen and hid the voice hint and Heading out. The greeting stays on one line and the right column is tighter, so everything shows at any time of day.

Needs Budget it 1.6 for the payday and Split it 2.2 or later for groups and chores. Everything else works as before without them.

## v2.11.4 · December 5, 2026

**Safer and steadier.** Fixes from the December 5 review: the bedroom screen, sign-in guessing, the home PIN, calendars, alarms and backups.

### Security
- **The bedroom screen can't switch off its own limits.** Turning off "This is the bedroom laptop" now needs your phone at home and the screen on the Home it computer itself, so nobody at the screen can drop the phone-at-home checks on the car, invites, your account and the money apps. Signing your assistants out from the bedroom screen needs your phone home too.
- **Nobody can lock you out by typing your name.** Wrong passwords aimed at your account slow it down, one try at a time, but never block it (the same as Split it and Budget it). An address still waits 15 minutes after 5 misses, five wrong sign-in codes end that sign-in, and ten in an hour pause codes for the account.
- **Changing your password signs your assistants out.** The keys Split it and Budget it use to reach Home it stay; "Sign out assistants" leaves them too (`node server.js mcp-revoke NAME` removes them). Turning on a sign-in code asks for your password.
- **Wrong home PINs wait longer each time** (15 minutes, an hour, 6 hours, then a day, until a right PIN), and each wait leaves a note in your Inbox.
- **Signing out ends that sign-in's live updates** and clears the phone's offline copy of the screen. A bedroom screen held back by the PIN no longer receives the words of reminders and answers. At most 20 live updates per person.
- **What the microphone hears stays out of the system log.** Only the outcome is logged; set VOICE_DEBUG=1 to log the words while fixing voice.
- The assistant sign-in page looks up an assistant's address at most 20 times an hour per visitor and remembers addresses that failed; the code step needs the return address again, and a refreshed sign-in ends the older one.
- Voice setup pins the Python packages it installs and refuses a model download that differs from the one this laptop had before (or from VOICE_MODEL_SHA / VOICE_SPEAKER_SHA when set).
- `./apps link` passes keys on standard input instead of the command line.

### Fixed
- **A big or old calendar no longer freezes Home it,** and a daily event that started years ago still shows. Feeds are read up to 5,000 events and 2 MB.
- **Two alarms in the same minute both ring,** one after the other, and each can be stopped or snoozed.
- **A routine still runs when the minute timer is late** (it checks every minute since the last look, up to 10).
- **An odd reply from a device on the Wi-Fi can't crash Home it,** and an unexpected error saves your data and restarts cleanly.
- Dates and times in a change must be text, and an everyday word ("okay", "the") can't become a way to say the wake word.

### Improved
- **The smaller data files can't be wiped by damage.** The at-home rule, devices, lights, routines, alarms, Spotify, the car and assistant sign-ins get a daily copy (.bak) that is put back if a file is damaged (the damaged one is kept), and a dated copy of all of them goes in data/backups every day, 30 kept.
- **Updates are tested beside the running app,** in a separate copy, so the app never runs untested files; a failed check is tried once more, the data files are copied aside before a restart, and a skipped update leaves a note in your Inbox.
- `./apps update` uses Home it's update.sh (released versions only, after the tests).

## v2.11.3 · December 5, 2026

**Start car fits the weather better.** Rain or fog on a mild evening no longer turns on the defrosters or a longer run.

### Fixed
- **Rain or fog alone doesn’t turn on defrost.** Drizzle, rain or fog used to switch on the front defrost at any temperature. Now they only turn on both defrosters when it is 3° or colder, when they can ice the glass.
- **Wind counts half.** The plan went by the wind-chill “feels like” alone, so a drizzly 7° evening that felt like 4.5° got the “Cold” plan. It now goes by halfway between the real temperature and how it feels, because wind doesn’t make a parked car colder than the air. That evening now gets 3 minutes at 22° with your seat on low.
- **Rear defrost only when frost is likely.** In the 0 to 5° band the rear defrost came on every time with the heated wheel. It now comes on only at 3° or colder.

## v2.11.1 · December 5, 2026

**Feels like an app on your phone.** Screens stay put when you drag them.

### Fixed
- **Nothing slides sideways on the phone.** Sheets only move up and down, the page doesn’t bounce past its ends, and date and time boxes fit their column on iPhone.
- **“Wake 10 minutes earlier?” fits on a phone.** Its two answers ran past the right edge of the screen; two answer buttons side by side now wrap their words.

## v2.11.0 · December 5, 2026

**A simpler phone.** The phone is now a small remote for leaving, being out and coming home. The bedroom screen keeps everything else. Each phone picks its own layout.

### New
- **One screen (the default).** No tabs: the car (Start, Lock, locked and fuel in one line), one Lights switch for every light, Heading out or I'm home, what needs you, and your to-dos. One line on top has the day, the weather now and your next shift or leave time.
- **Two tabs, for the phone that stays at home.** Today has what needs you and your to-dos. House has the car, each light, the TV, the PS5, Heading out and Goodnight.
- **This phone.** A small link at the bottom: pick the layout for this phone, make it the phone Away goes by, set the bedroom screen PIN, and sign out.

### Changed
- On the phone, Money, the week, hours and pay, adding an event, the weather page, the kitchen timer, the other lists, light colours and scenes, the TV remote, music and the other settings no longer show. They are still on the bedroom screen, and your assistant can still use them. Nothing was removed from Home it.

## v2.10.0 · December 4, 2026

**Priorities, and the odometer for Drive it.** Every to-do and everything under "Needs you" can be Low, Medium or High, with High shown first everywhere. Drive it, the new delivery-driving app, reads the car's odometer through Home it, so the logbook fills itself in and Home it keeps the Hyundai sign-in to itself.

### New
- **Low, Medium and High on to-dos.** A new to-do is Medium. On the Lists page each to-do has a small priority button: tap it to step through Medium, High and Low. The "New to-do" and "Edit to-do" sheets have a Low / Medium / High row too. High and Low show a small tag on the row; Medium shows nothing, so the list stays quiet.
- **The same on "Needs you".** Tap the pencil on an Inbox item and pick Low, Medium or High. What was "urgent" before is now High. Things waiting in Split it and Budget it count as Medium. An item you turn into a to-do keeps its priority.
- **Sorted by priority.** The To-do list, Shopping, your own lists and "Needs you" show High first, then Medium, then Low. Inside each, the order stays as it was (to-dos in the order you added them; Inbox items by due day, then newest).
- **By voice.** "Jar, add call the bank, high priority", "Jar, add milk to the shopping list, low priority", "Jar, remind me to call mom, it's urgent". To change one that is there: "Jar, make laundry low priority" or "Jar, mark call the bank as urgent". "Jar, what's in my inbox" reads High first.
- **For your assistant.** `add_todo` and `change_todo` take `priority`; `add_update` takes `priority` (the older `urgent` still works); the new `prioritize_update` sets it on an Inbox item. `list_todos`, `get_today` and `list_updates` are sorted by priority and say which items are High or Low. When an assistant sends an Inbox item again, the priority you set stays unless it sends a new one.
- **The odometer for Drive it.** Drive it, the new app for delivery driving, asks Home it for the car's odometer, fuel and range at the start and end of every shift. Home it reads them from Hyundai as the car last reported them: it never wakes, starts or locks the car to do it, and asks Hyundai at most every two minutes.
- Assistants can read the odometer too (`car_report`).
- `./apps link YOURNAME` links Drive it as well when it's on the same computer, and Your apps opens it.

### Fixed
- **The Inbox item sheet on a phone** ran past the right edge of the screen. Its buttons now stack.
- "Add a to-do call the bank" by voice no longer keeps the words "a to do" in the to-do.

### Security
- Drive it never sees your Bluelink email, password or PIN. It gets the reading through its own Home it key, which you can take back any time with `node server.js mcp-revoke YOURNAME`.

## v2.9.0 · December 4, 2026

**Jar learns your words, and Start car follows the weather.** When Jar hears a word it doesn't know, it asks what it means and remembers the answer, and a short voice training teaches it the words it gets wrong with your accent. Start car now picks the cabin temperature from the weather now, how cold (or hot) the car got overnight or in the sun, and says why. Everything stays on the laptop, with no AI behind it.

### New
- **Jar asks about words it doesn't know.** "Jar, turn the lite off": "I don't know the word lite. Did you mean light? Say yes, or say the word you meant." Say yes, say another word ("lamp"), or say skip, and Jar remembers it and turns the light off. A word it can't place is put on a list and asked about once in your Inbox too, so you can answer later.
- **My words** (Settings, Voice). Every word Jar has learned, by kind: **Call** (another way you say the wake word), **Where** (a light, a room or a device), **Action** (on, off, dim and the like) and **Other**. Teach a word yourself, answer the words Jar didn't know with one tap ("It means light"), ignore ones that don't matter, and forget any of them. By voice: "Jar, lite means lights", "Jar, when I say tubelight I mean lights", "Jar, forget the word lite".
- **Learn my voice.** Settings, Voice, Start voice training, or "Jar, learn my voice". Read twelve everyday sentences out loud the way you normally talk. Jar compares what whisper wrote with what each sentence says, and every word it got wrong becomes one of your words ("vether" means weather, "jor" wakes Jar). A word Jar already knows, like "of" heard for "off", is only swapped next to the word it came with ("lights of"), so other sentences still read right. "Stop training" ends it early. Nothing is recorded: only the words whisper wrote are kept, and, when the voice print model is installed, a fresh voice print for Only my voice (which stays on or off as you had it).

### Improved
- **A warmer cabin on cold mornings.** Start car used to aim for 21 to 23°. It now goes from 21° on a mild day up to 27° in bitter cold: 23° just above freezing, 24° just below, 25° below -5, 26° below -10. The run time follows the same steps (5 to 8 minutes in the cold).
- **The night counts.** Home it works out how cold your car got overnight. A car outside sinks to the night's low and warms back up with the air over about six hours, so a -9° night on a 3° morning is treated like a -9° morning. By the afternoon the night no longer counts.
- **Summer too.** A car parked in full sun gets about 15° hotter inside than the air (8° with some cloud), so a sunny 22° afternoon now gets air conditioning instead of fan only. Cooling goes from 21° (car around 25 to 30°) down to the coldest setting when the car is baking above 45°, running 4 to 8 minutes. The sun only counts in the day and when it is at least 15° out.
- **It says why.** Change this start now begins with the reason, for example, "Freezing (feels -6°, car about -7° after -8° overnight, so 25°)".
- **You still decide.** "Warmth" in the car settings (Cooler, Normal, Warmer) moves every start by 2°, and Change this start sets any temperature for one start. Home it still never starts the car by itself.
- **A sentence with a word Jar doesn't know is answered**, instead of Jar waiting for you to say it again.
- "Jar, only listen to me" sets up Only my voice. "Jar, learn my voice" now starts voice training.

## v2.8.1 · December 4, 2026

**Bills every 2 weeks add up right.** Budget it can now have bills that come every 2 weeks (biweekly) or every week.

### Fixed
- Budget it's bills every 2 weeks or every week keep how often they come, so subscriptions a month count them 26 or 52 times a year instead of 12.

## v2.8.0 · December 4, 2026

**The evening sets up the morning, and the bedroom screen knows who is home.** Home it sets the alarm for your next shift, checks the house at Goodnight, shows Environment Canada's weather warnings and adds time for snowy roads. With a PIN chosen, the bedroom screen is open when your phone is home, runs only the house when your partner's phone is home, and shows only the clock when nobody's is.

### New
- **Wake me for work.** Switch it on in Settings, Alarms and reminders, and Home it sets one alarm for your next shift: the start, minus the drive, minus your getting-ready time (45 minutes unless you change it). It follows the shift if it moves. Removing it means "not that morning", and "Bring it back" undoes that. With the wake-up light on, the bedroom lights brighten over the 15 minutes before it, when it's dark and you're home. Home it never moves an alarm by itself.
- **Night check.** After Goodnight (by button or by voice) the screen shows a short list: is the car locked, are the lights and the TV off, is there an alarm in time for tomorrow's shift, is there fuel for the drive, and is anything unusual in the weather. What's wrong has a button beside it (Lock, Turn off, Set the alarm). "Jar, night check" runs it any time, and it says what's wrong out loud. When everything is fine it closes by itself.
- **Weather warnings.** Environment Canada's warnings, watches and advisories for your town (free, no account). A warning shows as a pill on Today, in full on the Weather page, on the sleep clock, and once in your Inbox; it is ticked off there when it ends. "Jar, any weather warnings" reads them. Turn them off in Settings, Alarms and reminders.
- **A leave time that knows the weather.** When snow or freezing rain is forecast around the time you leave, the leave time moves earlier by your "extra for snow" minutes (10 unless you change it) and says why. Frost overnight adds "the windshield needs scraping". When snow is coming before a work alarm, Home it asks "Wake 10 minutes earlier?" on Today and in the night check; yes moves that one alarm, no leaves it.
- **Alarms and reminders that repeat.** "Jar, wake me up at 6:30 every weekday", "Jar, every day at 9 pm remind me to take my vitamins", or pick the days on the new Alarms and reminders page. Reminders can now be added on the screen too, and a reminder that rings has a Done button.
- **Spoken heads-ups (off until you switch them on).** "Leave in ten minutes" before a shift, with a word about slippery roads or a frosty windshield. And the morning summary by itself when you stop the alarm. Both are in Settings, Alarms and reminders.
- **More calendars, and Ontario's public holidays.** Up to six calendar links, each with a name and a colour, shown as a coloured dot beside its events. Ontario's public holidays show on their day (Settings, Calendars turns them off).
- **Sleep sounds.** Rain, a fan or soft noise through the laptop's speakers, for 15 minutes to 8 hours, fading out over the last minute. The laptop makes the sound itself: nothing is downloaded or streamed. "Jar, play rain for 30 minutes", "Jar, stop the rain", or the row on the sleep clock and in the bedroom.
- **Scenes that do more.** One of your saved scenes can also turn the TV on or off, open an app on it, and start or pause music. "Jar, movie night" runs your scene by its name.
- **Simple routines.** "When this happens, do that", up to twelve: at a time on the days you pick, around sunset, before a shift, when you come home, when you leave, or when an alarm is stopped. A routine can run a scene, turn the lights off, start music, say a line or put a note in the Inbox. "Only when I'm home" keeps the timed ones quiet in an empty house. A routine can never start, unlock or lock the car.
- **Battery care.** Settings, Health shows the laptop's battery, and a switch holds the charge near 60%, which is kinder to a battery that is always plugged in. The first time, Home it shows one command to run on the laptop so it is allowed to use that switch.
- **Ready-made routines for your assistant.** Settings, Assistant has three to copy into Muse or Claude: a morning brief to the Inbox, "here is a photo of my schedule", and a Sunday money check-in. The assistant can also find them itself as prompts.
- **New tools for your assistant.** `night_check`, `run_scene`, and `who_is_home`, which tells Split it and Budget it whether to show amounts.

### Improved
- **The connector speaks the newest MCP revision (2026-07-28)** next to the one assistants use today, so nothing has to be changed when Muse or Claude move over. With the newer one, a tool that can't be undone asks "are you sure" through the assistant before it runs. Assistants can also identify themselves with a Client ID Metadata Document instead of registering first.
- **Settings has pages for the new parts:** Alarms and reminders, Scenes and routines, Calendars, Who's home and PIN, and Assistant.
- **Your partner's phone.** Save it once under Who's home and PIN (or let Home it use the passenger phone the car already knows). Home it never switches anything on or off for it; it only tells Home it that someone you trust is in the house.

### Security
- **The at-home rule (off until you choose a PIN and switch it on).** On the bedroom screen:
  - **Your phone is home:** everything works, no PIN.
  - **Your phone is away and your partner's is home:** lights, TV, music, weather, timers, alarms and lists work. Money, the Inbox, pay, your apps, the car and Settings ask for the PIN.
  - **Nobody's phone is home:** only the clock and the weather show until the PIN is entered. Nothing of yours is sent to the screen.

  A right PIN opens the screen for 15 minutes, and "Lock this screen now" closes it sooner. Five wrong tries mean a 15 minute wait. A ringing alarm can always be stopped, and the car can always be locked or turned off. Starting the car still needs your phone at home, PIN or not. The laptop's voice can't take a PIN, so while something is held back it runs the house only, and with your partner home it leaves money out of what it says. Your own phone and other browsers sign in with your password as before.
- **The PIN is 4 to 8 digits and is kept only as a salted hash** in `data/lock.json`. Easy ones (1234, 1111) are refused.
- **Only a key made on the laptop can check the PIN for another app.** Budget it can ask Home it whether a PIN is right before it shows amounts; an assistant that signed in can't use that tool or see it.
- **The newer connector takes the key in the Authorization header only,** never in the link.

### Still to check on the laptop
These work in the tests and the preview but could not be tried on the real machine from here: Environment Canada's live feed, the sleep sounds through the speakers (`aplay`), and where this laptop keeps its battery care switch.

## v2.7.0 · December 4, 2026

### Improved
- **One to-do list instead of Today and Later.** The Lists page now shows one To-do list next to Shopping and the lists you made yourself. Everything that was on Later moved to the end of your to-do list, so nothing is lost. "Later" still works as a name for it in your assistant, so nothing breaks.

### Fixed
- **An update could be turned away by bad luck.** One of the checks the laptop runs before it installs a new version failed now and then for no real reason, and a version that fails its checks is not tried again. That check is steady now.

## v2.6.1 · December 4, 2026

### Fixed
- **The update to v2.6.0 didn't install on the laptop.** Two of the checks it runs before installing failed there. One of them, because the laptop has a real screen, actually dimmed the screen each time it ran. Now the checks never touch the real screen, and a reminder check no longer fails just after midnight.
- **Home it said the time and "TV off" out loud on its own.** Those were the same checks talking through the laptop's speakers while the update ran. The checks are silent now.

## v2.6.0 · December 4, 2026

**The laptop screen dims when nobody's using it.**

### New
- **A dimmer screen on the idle and night clocks.** When the big idle clock comes up, the laptop's own screen brightness goes down to 40% of your usual brightness. On the night clock it goes down to a soft glow. A tap brings it straight back to your usual brightness, exactly where you had it. Turn it off in Settings, Night and this screen, "Dim the screen". It changes the real screen brightness, not just darker colours, so it saves power too and is easier on the eyes at night. Only the laptop's own screen does this: phones are never dimmed.

## v2.5.0 · December 3, 2026

**Voice understands far more, and what's waiting in Split it and Budget it shows on your Inbox.** Jar hears you right more often and ignores the TV, and one Inbox now shows what needs you in all three apps.

### New
- **Hundreds of new ways to say commands.** Voice now reads sentences the way Home Assistant's Assist does: a list of sentence patterns for every command (over 370 of them), all offline and with no AI. Alarms, timers, reminders, lights, scenes, the TV, the PS5, music, weather, the time, bills and the Inbox all have many phrasings. When a sentence could mean two things, the most specific one wins: "turn off all alarms" cancels alarms and never touches the lights.
- **More than one thing at once.** "Turn off the TV and the PS5", "turn off the lights and the TV", "pause the music and turn on the lights".
- **Alarms you can manage by voice.** "What alarms do I have", "cancel my 7 am alarm", "cancel tomorrow's alarm", "cancel all alarms". With several alarms and no time said, Jar lists them and asks which one, or all of them.
- **Reminders and the Inbox by voice.** "What reminders do I have", "cancel the reminder about the oven", "cancel all reminders", "what's in my inbox".
- **"Turn it off" works.** It means what you just used (the lights, the TV, the PS5, the music or the timer). If nothing was used in the last 10 minutes, Jar asks what to turn off. A ringing alarm is stopped first.
- **Jar ignores the TV.** Like Alexa, Jar now checks twice: after it thinks it heard "Jar", whisper must also hear "Jar" at the very start of the sentence, or nothing happens. "Yeah" or "okay" from a show no longer wakes it.
- **The TV turns down while you talk.** When the TV is on, Jar lowers its volume the moment it hears "Jar" and puts it back after answering, so it hears you over the show. Turn this off in Settings, Voice. With the TV on, only clear, whole commands count, and Jar doesn't guess or ask "did you mean" about TV talk.
- **Only my voice (optional).** Say "Jar, learn my voice" and then four short sentences. Jar keeps a voice print (only numbers, never a recording, on the laptop only) and from then on answers only voices that sound like yours. "Jar, listen to everyone" deletes it. It's a filter to cut out the TV and visitors, not a lock: a similar voice can still get through.
- **Questions when unsure.** If a sentence matches two different things equally well, Jar asks "Did you mean the alarms or the lights?" and you answer without the wake word.
- **Waiting in your other apps.** When Split it and Budget it are linked, the Inbox has a new section with what they say needs you: money a housemate says they sent that you haven't confirmed, a bill whose amount needs typing in, a chore that's your turn, charges you moved over from Budget it that are waiting to be split (once Split it has its To split list), new bank charges to check, a budget that's gone over, and Budget it's alerts. Each has an Open button that takes you to the app, already signed in. Nothing to tick: an item leaves by itself once it's done in the app.
- **Counted in "needs you".** They're part of the number on the Inbox tab and on Today, and when there's room on Today they show under Needs you with an arrow instead of a tick.
- **One money answer for your assistant.** A new `money_today` tool gives Muse or Claude your safe-to-spend, who owes whom, bills due in the next two weeks and what's waiting in both apps, in one answer. `whats_due` lists what's waiting too. Both only read; changing anything is still done through Split it's or Budget it's own connector.

### Improved
- **Your own choice of speech model.** WHISPER_MODEL in home-it.env picks the whisper model. base stays the default: on this laptop small took 2.6 times as long and wasn't more accurate.
- **Voice log.** Each sentence after the wake word is logged with both hearings and what ran, to make problems easy to find.
- **Private when you want it.** Company mode hides all of this along with the rest of your money, and Hide amounts turns the figures in these lines into dots.
- **Works with the Split it you have now.** The current Split it answers in sentences, and Home it reads those. A newer Split it sends the same list as numbers, which Home it uses when it's there.

### Fixed
- **The wrong hearing won.** After "Jar", Home it hears each sentence twice. The word-list hearing was preferred, and it was the wrong one almost every time on December 3 ("Turn off PS5" became "turn up ye bright", so the lights got brighter). Whisper's hearing now comes first, and the word-list hearing is used only when whisper's makes no sense.
- **Jar heard itself.** Its own question ("What time should I set the alarm for?") was picked up by the microphone and mixed into your answer. The sound recorded while Jar talks is now thrown away, and anything that repeats what Jar just said is ignored.
- **Made-up sentences.** On quiet moments whisper sometimes "heard" its hint sentences ("Play music on the TV. What time is it?") and turned the TV on. The hints are gone, and if they ever show up they're ignored.
- **The wake word heard as another word.** "Jure, turn on light" or "Yeah" right after the wake word now count as Jar.
- **Times like "5.40 pm".** Alarms said with a time now set straight away, morning or evening as said, without asking "What time?" again.
- **A new command while Jar waits for an answer.** Saying something else, like "start the car", now does that instead of "Sorry, how long?".
- **"Remind me tomorrow at 9 to pay rent"** reminded you to "morrow to pay rent".
- **A long Inbox scrolls.** With more than about six things on the Inbox, the rows on the bedroom screen were squeezed into the card and ran into each other. The list scrolls now.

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
