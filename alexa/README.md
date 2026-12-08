# Talk to Home it through Alexa

With this, an Echo (or the Alexa app) can run Home it:

- "Alexa, ask Home it to turn off the lights"
- "Alexa, ask Home it how much I have" (your Budget it balances)
- "Alexa, ask Home it to start my car" (it asks for your voice code first)
- "Alexa, ask Home it what's the weather", "... to set a timer for 10 minutes", "... what's on my shopping list"

All four apps answer through Home it:

| App | Say "Alexa, ask Home it ..." |
| --- | --- |
| Home it | "... to add milk to my list", "... to remind me at 5 to call mom", "... what's my day", "... to turn on the TV" |
| Budget it | "... how much I have", "... how much I can spend", "... how my budgets are doing", "... what bills are due" |
| Split it | "... who owes me", "... how much I owe", "... to split 40 dollars for groceries" (it reads it back; say yes) |
| Drive it | "... how much I made driving this week", "... if 14 dollars for 8 kilometres is worth it" |

Anything Home it's own voice understands works after "Alexa, ask Home it ...". Drive it answers once `./apps link YOURNAME`
has been run again on the laptop (that links Drive it to Home it too).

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
4. **Your phone, or your voice code.** Starting the car and money answers go ahead while your phone is on the
   home Wi-Fi. When it isn't, Alexa asks your 4-number voice code first (money never asks if you switch that
   off). The code counts for that one conversation only, and after 5 wrong codes Alexa has to wait 15 minutes.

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

## Plain phrases: "Alexa, turn off the lights", "Alexa, turn on the car"

This makes Home it's lights (one per room), saved scenes, TV, PS5 and car show up in the Alexa app as devices,
so plain phrases work with no "ask Home it" and no routines:

- "Alexa, turn off the lights" / "Alexa, set the bedroom lights to 30 percent"
- "Alexa, turn on Movie" (a scene you saved in Home it)
- "Alexa, turn on the TV" / "Alexa, turn off the PlayStation"
- "Alexa, turn on the car": Alexa asks "Are you sure?", and Home it starts it **only while your phone is on the home
  Wi-Fi**. Away from home, say "Alexa, ask Home it to start my car" and give your voice code.
  "Alexa, turn off the car" always works. You can take the car out under Settings → Assistant → Alexa.

Amazon only sends device requests to an AWS Lambda function, so this needs a free AWS account (it asks for a card,
but a home this size stays inside the free tier: it costs $0). The Lambda is one small file that passes requests on to Home it.
It is a second skill next to the first one. One time, about 15 minutes:

1. **Home it:** Settings → Assistant → Alexa → **Make sign-in details**. Keep that page open: it shows the
   Client ID, Client secret, Lambda key and addresses once.
2. **AWS:** sign in at <https://console.aws.amazon.com>. Top right, pick the region **US East (N. Virginia)**
   (Alexa in Canada and the US only calls that one).
   - Open **Lambda → Create function**. Name `home-it-alexa`, runtime **Node.js 22.x**. Create.
   - In the code box, open `index.mjs`, replace everything with [`lambda/index.mjs`](lambda/index.mjs), click **Deploy**.
   - **Configuration → Environment variables → Edit**: add `HOME_IT_URL` = `https://home.budgetit.ca` and
     `HOME_IT_KEY` = the Lambda key from Home it. Save.
   - **Configuration → General configuration → Edit**: Timeout **10 seconds**. Save.
   - Copy the **Function ARN** at the top right (it starts with `arn:aws:lambda:us-east-1:`).
3. **Alexa developer console** (<https://developer.amazon.com/alexa/console/ask>): **Create Skill**, name
   `Home it devices`, type **Smart Home**, **Provision your own**. Copy its **Skill ID**.
4. **Back in AWS Lambda:** **Add trigger → Alexa → Alexa Smart Home**, paste that Skill ID, Add.
5. **Alexa console, your Home it devices skill:**
   - **Smart Home → Default endpoint**: paste the Function ARN. Tick **North America** and paste it there too. Save.
   - **Account Linking**: Auth Code Grant. Fill in from Home it: Authorization URI, Access Token URI,
     Your Client ID, Your Secret. Authentication scheme: **Credentials in request body**. Scope: `home-it`. Save.
6. **Alexa app on your phone:** More → Skills & Games → Your Skills → **Dev** → Home it devices → **Enable**. Sign in
   with your Home it name and password. Then tap **Discover devices**. Done.

If you also turned on the WiZ skill, your lights show up twice; turn one of them off in the Alexa app.

**Balances** can't be a device, so ask "Alexa, ask Home it how much I have". If you want plain
"Alexa, how much do I have", make that one routine: Alexa app → More → Routines → + → When you say
`how much do I have` → Add action → Customized → `ask home it how much I have`. Amazon doesn't let apps make
routines for you.

## If something doesn't work

- **"This Alexa isn't linked"** every time: type the code in Home it within 10 minutes; ask again for a new one.
- **"There was a problem with the requested skill's response"**: Home it turned the request down. On the
  laptop, `journalctl --user -u home-it -n 30` shows why (for example `not your skill` means the Skill ID in Home it
  doesn't match).
- **Car or money answers say they need a voice code**: set one in Settings → Assistant → Alexa.
- **Devices don't show up**: in the Alexa app, Devices → + → Add device → Other → Discover. If Alexa says the skill
  couldn't be reached, check the two Lambda settings (HOME_IT_URL, HOME_IT_KEY) and that the Lambda is in N. Virginia.
- **"Turn on the car" says the device isn't responding**: your phone wasn't on the home Wi-Fi. Use
  "Alexa, ask Home it to start my car" and your code.
