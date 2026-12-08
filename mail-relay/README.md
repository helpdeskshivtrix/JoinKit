# JoinKit mail relay (optional)

Sends JoinKit e-mails through `smtp.gmail.com` with a **Gmail App Password**. Apps Script cannot open SMTP sockets, so it calls this small service instead.

```
cp .env.example .env     # fill SMTP_USER, SMTP_PASS (app password), RELAY_SECRET
npm install
node --env-file=.env server.js        # Node 20.6+   (or export the variables yourself)
```
Docker: `docker build -t joinkit-relay . && docker run -p 8080:8080 --env-file .env joinkit-relay`
Any host works (Render, Railway, Fly.io, VPS). Put it behind HTTPS. Health check: `GET /health`.
Test without sending: set `RELAY_DRY_RUN=1`.
Then add Script Properties `SMTP_RELAY_URL` and `SMTP_RELAY_SECRET` in Apps Script (see SETUP.md section 5).
Gmail limits still apply (about 500 recipients/day for Gmail, 2000 for Workspace via SMTP).
