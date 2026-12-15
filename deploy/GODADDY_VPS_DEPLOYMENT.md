# GoDaddy VPS Production Deployment Guide (Ubuntu + Node.js 22 + PM2 + Nginx + SSL + LiveKit)

## 1. Domain DNS Configuration (GoDaddy DNS)
In your GoDaddy DNS Management panel, create:
- `A` record: `@` -> `<YOUR_VPS_PUBLIC_IPV4>` (TTL 600s)
- `A` record: `www` -> `<YOUR_VPS_PUBLIC_IPV4>`
- *(Optional if self-hosting LiveKit on the same VPS)* `A` record: `livekit` -> `<YOUR_VPS_PUBLIC_IPV4>`

## 2. Server Provisioning (Ubuntu 22.04 / 24.04 LTS)
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git nginx certbot python3-certbot-nginx postgresql-client ufw

# Install Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v  # Expect v22.x

# Install PM2 globally
sudo npm install -g pm2
```

## 3. Firewall Configuration (UFW + GoDaddy Cloud Firewall)
**Important WebRTC / LiveKit Networking Note:**
A standard Nginx HTTP/HTTPS reverse proxy (`80/443`) handles REST APIs, Next.js pages, and Socket.IO WebSockets, **but it alone CANNOT carry WebRTC audio/video media streams**.

Choose one of two LiveKit architectures:
1. **LiveKit Cloud (Recommended):** LiveKit Cloud hosts the SFU media servers and TURN/STUN relays. Open only `22`, `80`, and `443` on your GoDaddy VPS. Set `LIVEKIT_URL=wss://your-project.livekit.cloud`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in `apps/api/.env`.
2. **Self-Hosted LiveKit Server:** Open these additional ports in **both** Ubuntu UFW and GoDaddy's Cloud Firewall:
   - `7880/tcp` (LiveKit signaling WebSocket behind Nginx TLS `wss://livekit.yourdomain.com`)
   - `7881/tcp` (WebRTC over TCP fallback)
   - `7882/udp` or `50000:60000/udp` (WebRTC ICE/RTP media streams)
   - `3478/udp` and `5349/tcp` (Built-in TURN/TLS for restrictive NATs/corporate firewalls)

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
# Uncomment if self-hosting LiveKit on this VPS:
# sudo ufw allow 7881/tcp
# sudo ufw allow 7882/udp
# sudo ufw allow 50000:60000/udp
# sudo ufw allow 3478/udp
# sudo ufw allow 5349/tcp
sudo ufw enable
sudo ufw status
```

## 4. Application Setup & Production Build
```bash
sudo mkdir -p /var/www/aether && sudo chown -R $USER:$USER /var/www/aether
cd /var/www/aether
git clone <YOUR_REPO_URL> .

npm ci
```

Create production environment files:
- `apps/api/.env`:
  ```env
  NODE_ENV=production
  PORT=4000
  CORS_ORIGIN=https://yourdomain.com,https://www.yourdomain.com
  APP_URL=https://yourdomain.com
  SUPABASE_URL=https://your-project.supabase.co
  SUPABASE_ANON_KEY=your-anon-key
  SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
  DATABASE_URL="postgresql://postgres.yourref:password@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres"
  LIVEKIT_URL=wss://your-project.livekit.cloud
  LIVEKIT_API_KEY=your-livekit-api-key
  LIVEKIT_API_SECRET=your-livekit-api-secret
  ```
- `apps/web/.env.local`:
  ```env
  NEXT_PUBLIC_API_URL=https://yourdomain.com
  NEXT_PUBLIC_SOCKET_URL=https://yourdomain.com
  NEXT_PUBLIC_APP_URL=https://yourdomain.com
  NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-anon-key
  NEXT_PUBLIC_LIVEKIT_URL=wss://your-project.livekit.cloud
  ```

Run migrations & production build:
```bash
npm run db:migrate --workspace=@aether/api
npm run build
```

## 5. PM2 Process Management & Reboot Persistence
```bash
mkdir -p logs
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup systemd
# Run the sudo env PATH=... command printed by pm2 startup
```

Monitor logs & processes:
```bash
pm2 status
pm2 logs aether-api --lines 100
pm2 logs aether-web --lines 100
```

## 6. Nginx Reverse Proxy & Let's Encrypt SSL
```bash
sudo cp deploy/nginx/aether.conf /etc/nginx/sites-available/aether.conf
# Edit yourdomain.com in /etc/nginx/sites-available/aether.conf
sudo ln -s /etc/nginx/sites-available/aether.conf /etc/nginx/sites-enabled/aether.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

# Issue Let's Encrypt SSL certificate and enable automatic renewal
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
sudo certbot renew --dry-run
```

## 7. Database Backup Strategy
1. Enable **Supabase Point-in-Time Recovery / Daily Backups** in your Supabase project.
2. Schedule `deploy/scripts/backup-db.sh` via `crontab -e` for daily off-site `pg_dump` snapshots (14-day retention):
   ```cron
   0 3 * * * DATABASE_URL="postgresql://..." /var/www/aether/deploy/scripts/backup-db.sh >> /var/log/aether-backup.log 2>&1
   ```

## 8. Post-Deployment Verification
- `curl -s https://yourdomain.com/health` returns `{"success":true,"data":{"status":"ok",...}}`
- Open `https://yourdomain.com` in two browsers, verify Socket.IO WebSocket upgrade (`101 Switching Protocols` on `/socket.io/`), real-time chat, DMs, attachments, and LiveKit voice/video calls.
