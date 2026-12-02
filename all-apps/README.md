# All your apps on one computer

Split it, Budget it and Home it are three apps made to run side by side. This folder starts, stops, updates and links all three with one command, `./apps`.

Once linked:

- Home it shows your Split it balance and your Budget it safe-to-spend, and its **Open** buttons open those apps already signed in. On the bedroom screen they open inside Home it, with a **Back to Home it** button.
- Each app has a **Your apps** button (four squares) that opens the other two.
- Budget it can send a charge to Split it as a shared expense.

## Every day

```
./apps status            which are running, and where to open them
./apps start             start all three (or one: ./apps start split-it)
./apps stop              stop them
./apps restart
./apps update            the newest version of each, then a restart
./apps logs home-it      an app's latest messages (Ctrl+C to stop watching)
```

`./apps` finds each app by itself: a Docker container named `split-it`, `budget-it` or `home-it`, a systemd user service with that name, or a folder in your home folder (`~/split-it`, `~/Budget-it`, `~/Home-it`). Mixed is fine, for example Home it as a service and the other two in Docker. If it can't find one, copy `apps.conf.example` to `apps.conf` and say where it is.

## Linking them, once

Add yourself to each app with the same name, then:

```
./apps link YOURNAME
```

That makes a key for your other apps in Split it and Budget it (`node server.js mcp-key YOURNAME --apps`), gives Home it both (its money cards), and gives Budget it the Split it one. Run it again any time: a new key replaces the old one. Each app lists the key under AI assistants, as "Your other apps", where you can remove it.

The **Your apps** buttons need each app to know where the others are. Put these in each app's `.env` file (the compose file here already does):

| App | Settings |
| --- | --- |
| Split it (`split-it.env`) | `BUDGET_IT_URL=http://localhost:8090` and `HOME_IT_URL=http://localhost:8100` |
| Budget it (`budget-it.env`) | `SPLIT_IT_URL=http://localhost:8080` and `HOME_IT_URL=http://localhost:8100` |
| Home it (`home-it.env`) | `SPLIT_IT_URL=http://localhost:8080` and `BUDGET_IT_URL=http://localhost:8090` |

Use the addresses people open. When an app has an https address (a tunnel), use that, so the buttons work from a phone too. An address on `localhost` is only shown on this computer.

## A fresh computer: everything in Docker

```
./apps install                                   builds all three from GitHub and starts them
docker exec -it split-it node server.js add-user YOURNAME
docker exec -it budget-it node server.js add-user YOURNAME
docker exec -it home-it node server.js add-user YOURNAME
./apps link YOURNAME
```

`compose.yaml` runs them on this computer's own network, listening on this computer only (8080, 8090, 8100). Each app's other settings (email, Google sign-in, Plaid keys, backups) go in `split-it.env`, `budget-it.env` and `home-it.env` next to `compose.yaml`. On a Mac, turn on host networking in Docker Desktop first (Settings, Resources, Network).

Home it's bedroom screen (`home-it-screen.sh`) works the same with Home it in Docker: it opens `http://localhost:8100`.

## Reaching them from a phone (a tunnel)

The apps only listen on this computer. To reach one from anywhere, point a tunnel at its port. With a Cloudflare tunnel that's one entry per app in its config (`~/.cloudflared/config.yml`), above the last catch-all line, and a DNS route:

```yaml
ingress:
  - hostname: home.budgetit.ca
    service: http://localhost:8100
  # ...the entries already there stay as they are
  - service: http_status:404
```

```
cloudflared tunnel route dns TUNNEL-NAME home.budgetit.ca
```

Then set that app's `PUBLIC_URL` (for example `PUBLIC_URL=https://home.budgetit.ca` in `home-it.env`), use the https address in the other apps' settings above, and restart. An AI assistant (Claude, Muse) can then connect to `https://home.budgetit.ca/mcp`. Only add routes for your own apps; leave the others in the tunnel's config alone.

## When something's off

- `./apps status` says stopped: `./apps logs NAME` shows why.
- Home it's money cards say "Can't reach": Home it reaches the other two at `http://localhost:8080` and `:8090`. When they run somewhere else (inside Coolify, for example), set `SPLIT_IT_LOCAL` and `BUDGET_IT_LOCAL` in `apps.conf` and run `./apps link YOURNAME` again.
- Open shows a sign-in page: run `./apps link YOURNAME` again. The bedroom screen can only show an app inside itself when that app lists Home it in `HOME_IT_URL`.
