# Talk to Home it through Alexa

With this, an Echo (or the Alexa app) can run Home it:

- "Alexa, ask Home it to turn off the lights"
- "Alexa, ask Home it how much I have" (your Budget it balances)
- "Alexa, ask Home it to start my car" (it asks for your voice code first)
- "Alexa, ask Home it what's the weather", "... to set a timer for 10 minutes", "... what's on my shopping list"

Anything Home it's own voice understands works after "Alexa, ask Home it ...".

It is a **private skill**: it lives in your own Amazon developer account, only your Amazon account can use it,
and it never goes into the Alexa store. It costs nothing, and you don't need AWS: Amazon talks to Home it
straight through your tunnel address.

## Is it safe?

Home it checks four things on every request:

1. **Amazon signed it.** The request must carry Amazon's signature and be under 150 seconds old. Nothing else
   on the internet can use the `/alexa` address.
2. **It's your skill.** The skill ID must match the one you save in Home it.
3. **It's your Alexa.** The first time, Alexa says a link code, and you type it into Home it. Other people's
   Alexas get nothing.
4. **Your voice code.** Anyone in the room can talk to an Echo, so **starting the car always needs your
   4-number voice code**. Money answers need it too, unless you switch that off. The code counts for that
   one conversation only, and after 5 wrong codes Alexa has to wait 15 minutes.

Lights, the TV, timers, the weather and lists need no code, like Home it's own voice.
Unlocking the car by voice is never possible.

## Set it up (about 10 minutes, once)

You need: Home it reachable at its tunnel address (`https://home.budgetit.ca`), and the free Amazon developer
account (sign in with the same Amazon account your Echo uses).

1. Open <https://developer.amazon.com/alexa/console/ask> and sign in with **the same Amazon account as your Echo**.
2. Click **Create Skill**.
   - Name: `Home it`. Primary locale: **English (CA)** (the same language your Echo uses).
   - Type of experience: **Other**. Model: **Custom**. Hosting: **Provision your own**.
   - Template: **Start from Scratch**. Click **Create Skill**.
3. On the left, open **Interaction Model → JSON Editor**. Delete what is there, paste the whole of
   [`interaction-model.json`](interaction-model.json), click **Save**, then **Build skill**.
4. On the left, open **Endpoint**. Pick **HTTPS**. Default Region:
   `https://home.budgetit.ca/alexa`. Below it, pick
   **"My development endpoint is a sub-domain of a domain that has a wildcard certificate from a certificate authority"**.
   Click **Save**.
5. At the top of the Endpoint page, copy the **Skill ID** (it starts with `amzn1.ask.skill.`).
6. In Home it, open **Settings → Assistant**. Under **Alexa**, paste the Skill ID and save. Set your
   4-number **voice code** there too.
7. Back in the Alexa console, open the **Test** tab and switch testing to **Development**. That turns the skill on for
   your Echo and your Alexa app.
8. Say: **"Alexa, open Home it."** Alexa reads out a 6-number link code. Type it under Alexa in Home it
   (Settings → Assistant) within 10 minutes. Done.

## Say it without "ask Home it"

Alexa Routines can give any sentence you like to Home it:

1. Alexa app → **More → Routines → +**.
2. **When this happens → Voice →** type `start my car`.
3. **Add action → Custom (Customized) →** type `ask home it to start my car`.
4. Save. Now "Alexa, start my car" works. Make one for `how much do I have` the same way.

If Alexa asks for the voice code after a routine and doesn't wait for the answer, say
"Alexa, ask Home it to start my car" instead.

**Lights:** your WiZ bulbs also work with Alexa's own WiZ skill (Alexa app → Skills → WiZ → Enable, sign in with your
WiZ account). Then plain "Alexa, turn off the lights" works with no extra words. Home it still knows when they change.

## If something doesn't work

- **"This Alexa isn't linked"** every time: type the code in Home it within 10 minutes; ask again for a new one.
- **"There was a problem with the requested skill's response"**: Home it turned the request down. On the
  laptop, `journalctl --user -u home-it -n 30` shows why (for example `not your skill` means the Skill ID in Home it
  doesn't match).
- **Car or money answers say they need a voice code**: set one in Settings → Assistant → Alexa.
