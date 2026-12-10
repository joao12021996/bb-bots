# bb-bots online relay

A small WebSocket server that forwards messages between devices in the same online room.
The game connects to `wss://api.spotlegame.co.uk/bb-relay` (see `RELAY_URL` in `src/playerMode/net/room.ts`).

## Run locally

```sh
cd server && npm install && node relay.js          # listens on 127.0.0.1:8787
# in the repo root, another terminal (PowerShell: $env:REACT_APP_RELAY_URL="ws://localhost:8787"; npm start)
REACT_APP_RELAY_URL=ws://localhost:8787 npm start
```

## Tests

```sh
cd server && npm install && npm test
```

## Limits

So one visitor (or one script) can't take the relay down for everyone:

- **Websites**: browsers must come from one of our sites. `ALLOWED_ORIGINS` is a comma-separated list of hostnames
  (`.example.com` also allows every subdomain); the default is `.spotlegame.co.uk,.github.io,localhost,127.0.0.1`.
  A connection with no `Origin` at all (wscat, a script) is let in, and the limits below still apply to it.
- **Per address**: 12 connections (`MAX_CONNECTIONS_PER_IP`), 6 open rooms it started (`MAX_ROOMS_PER_IP`),
  2 public listings (`MAX_LISTINGS_PER_IP`). The address comes from `CF-Connecting-IP`, then `X-Forwarded-For`.
- **Per connection**: 100 messages and 512 KB a second, with room for bursts. A connection that goes over gets
  `{"op":"error","reason":"slow down"}`, and is dropped the third time.

Set the environment variables in the systemd unit (`Environment=ALLOWED_ORIGINS=...`) to change them.

To let another of our sites use the relay (Hidabout's matches against a friend go through it too), run on the droplet:

```sh
curl -fsSL https://raw.githubusercontent.com/joao12021996/bb-bots/master/server/allow-origin.sh | bash -s example.com
```

It adds `.example.com` (the domain and its subdomains) to what's allowed now, in a systemd drop-in that
`droplet-setup.sh` leaves alone, restarts the relay and checks a handshake from that site gets through.

## Is it up?

`curl https://api.spotlegame.co.uk/bb-relay/health` answers with the number of connections, rooms, players and
listings, and how many connections were refused or dropped since it started.

## Play counts

The game posts anonymous counter names (`week:3`, `comp:maze-runner`, `leave:step:veto`) to `/bb-relay/count`,
and the relay adds one to each for the day. It keeps nothing else: no addresses, no ids. Read them with

```sh
curl "https://api.spotlegame.co.uk/bb-relay/counts?days=30"
```

- `DATA_DIR`: where `counts.json` is kept (the setup script uses `/var/lib/bb-relay`). Not set: memory only.
- `STATS_TOKEN`: if set, reading needs `?token=...`.

## Short links and the daily

- `POST /bb-relay/s` with a season's code (text/plain) answers `{"id":"Ab3dE9xYz1"}`; `GET /bb-relay/s/<id>` gives the
  code back. The game shares `…/houseguests/?s=<id>` links, and falls back to the long `?season=` link when the relay
  doesn't answer. Kept in `DATA_DIR/links/` (one small file each, about 8 KB), up to `MAX_LINKS` (default 50000).
  20 new links a minute per address.
- `GET /bb-relay/daily?d=2026-12-09`: how many finished that date's daily in each place, for the daily card's
  "you did better than 61%". Only the `daily:<date>:place:<n>` counts; open to everyone, no token.

## Droplet setup: one command

On the droplet that already runs CoSpotle, as root:

```sh
curl -fsSL https://raw.githubusercontent.com/joao12021996/bb-bots/master/server/droplet-setup.sh | bash
```

Run it again to update the relay. The manual steps below show what it does.

## Home PC instead of the droplet

On a Linux PC set up with CoSpotle's `home-setup.sh` (Caddy on 127.0.0.1:8080 behind a Cloudflare Tunnel),
run the same command above. The relay's route goes into `/etc/caddy/sites.d`, which the home Caddyfile imports.
Check locally with `npx wscat -c ws://127.0.0.1:8080/bb-relay`.

## Droplet setup (manual)

1. **DNS**: point `api.spotlegame.co.uk` (an A record) at the droplet's IP. Skip this if it already points there.
2. **Node 20 + Caddy**
   ```sh
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs
   sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
   sudo apt update && sudo apt install -y caddy
   ```
3. **Copy the relay** (from your PC, in the repo root):
   ```sh
   scp server/relay.js server/package.json root@<droplet-ip>:/opt/bb-relay/
   ```
   Then on the droplet:
   ```sh
   sudo useradd --system --no-create-home bbrelay || true
   cd /opt/bb-relay && sudo npm install --omit=dev
   ```
4. **systemd**: create `/etc/systemd/system/bb-relay.service`:
   ```ini
   [Unit]
   Description=bb-bots online relay
   After=network.target

   [Service]
   User=bbrelay
   WorkingDirectory=/opt/bb-relay
   ExecStart=/usr/bin/node /opt/bb-relay/relay.js
   Restart=always
   Environment=PORT=8787

   [Install]
   WantedBy=multi-user.target
   ```
   ```sh
   sudo systemctl daemon-reload && sudo systemctl enable --now bb-relay
   journalctl -u bb-relay -f      # should say "listening on 127.0.0.1:8787"
   ```
5. **Caddy** (TLS + WebSocket proxy). In `/etc/caddy/Caddyfile`:
   ```
   api.spotlegame.co.uk {
       handle /bb-relay* {
           reverse_proxy 127.0.0.1:8787
       }
       # ...anything else api.spotlegame.co.uk already serves goes here
   }
   ```
   ```sh
   sudo systemctl reload caddy
   ```
   If nginx (or something else) already serves `api.spotlegame.co.uk` on 443, don't install Caddy. Add this
   to that site's nginx config instead:
   ```nginx
   location /bb-relay {
       proxy_pass http://127.0.0.1:8787;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_read_timeout 1h;
   }
   ```
6. **Firewall**: `sudo ufw allow 80,443/tcp` (and in the DigitalOcean cloud firewall, if you use one). Keep 8787 closed.
7. **Check from your PC**: `npx wscat -c wss://api.spotlegame.co.uk/bb-relay`, then type
   `{"op":"join","room":"test","id":"me"}`. The reply should be `{"op":"welcome","peers":[]}`.

## Updating

Copy the new `relay.js` over, then run `sudo systemctl restart bb-relay`. Connected players reconnect automatically.
