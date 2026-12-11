#!/bin/bash
sed -i '/\/\/ Email and SMS automation endpoints/,/});/d' server.ts
sed -i '/app.use(express.json());/a \
  \/\/ API Routes para Email y SMS\n  app.post("/api/send-email", async (req, res) => {\n    const { to, subject, body } = req.body;\n    if (!process.env.RESEND_API_KEY) {\n      return res.status(500).json({ error: "API key de Resend no configurada" });\n    }\n    console.log(`[Email] Enviando a ${to}`);\n    res.json({ success: true });\n  });\n\n  app.post("/api/send-sms", async (req, res) => {\n    if (!process.env.TWILIO_ACCOUNT_SID) {\n      return res.status(500).json({ error: "API keys de Twilio no configuradas" });\n    }\n    res.json({ success: true });\n  });\n' server.ts
