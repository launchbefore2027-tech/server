# Tanishra — Scratch & Win Server

Node.js/Express backend for the Tanishra lucky scratch platform: wallet
deposits via payment gateway, tournaments, scratch tickets, gold/silver
rewards and redemption, referrals, and admin management APIs.

## Stack

- Express + Mongoose (MongoDB)
- JWT auth with OTP login (Resend email)
- SunPay/BladePay payment gateway (payin webhooks + payouts)
- Cloudinary media uploads

## Run

```bash
npm install
cp .env.example .env   # fill in secrets
npm start              # node server.js
```

`GET /api/health` returns `{"success":true,"status":"ok"}` when up.

## Deploy

Deployed on Render — see `render.yaml` for the service blueprint and
required environment variables.

## Tests

```bash
npm test
```
