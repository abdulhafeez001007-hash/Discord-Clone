# GoDaddy VPS Deployment & Networking Architecture

## Why a Persistent Node.js Backend Is Required
Unlike serverless deployments, Aether maintains stateful WebSocket/Socket.IO connections, presence heartbeats, typing indicators, and room subscriptions inside a long-lived Express + Socket.IO process managed by **PM2** on Ubuntu LTS behind **Nginx**.

## WebRTC & LiveKit Networking Requirements
**Important:** A standard HTTP/HTTPS reverse proxy (such as Nginx on ports 80/443) alone **cannot** carry WebRTC audio/video media streams!

LiveKit media transport requires one of the following:
1. **LiveKit Cloud** (recommended for rapid production rollout): LiveKit Cloud hosts the SFU media servers, TURN/STUN infrastructure, and UDP/TCP media ports. Your GoDaddy VPS backend only calls the LiveKit Server SDK over HTTPS to mint short-lived JWT room tokens (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`), while browser clients connect directly to LiveKit Cloud.
2. **Self-Hosted LiveKit Server** (on the same or dedicated VPS):
   - **Signaling / WebSocket**: TCP `7880` (proxied behind Nginx TLS on `443` via `wss://livekit.yourdomain.com`).
   - **WebRTC ICE / Media (UDP)**: UDP `7882` (single-port mux) or UDP range `50000-60000` open in UFW and GoDaddy VPS firewall.
   - **WebRTC over TCP fallback**: TCP `7881`.
   - **Built-in TURN/TLS** (required for users behind restrictive corporate/symmetric NAT firewalls): TCP `5349` (or `443` on a dedicated IP) and UDP `3478`.

Full Nginx, Let's Encrypt SSL, UFW firewall, systemd/PM2 startup, and backup runbooks will be finalized in Phase 10.
