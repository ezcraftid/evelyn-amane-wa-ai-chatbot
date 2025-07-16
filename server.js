require('dotenv').config(); // Aktifkan .env

const { makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const fetch = require('node-fetch');
const express = require('express');

// === Konfigurasi dari .env ===
const config = {
  openrouterApiKey: process.env.OPENROUTER_API_KEY,
  model: 'openai/gpt-4o-mini',
  adminNumber: process.env.ADMIN_NUMBER + '@s.whatsapp.net' // dari .env
};

// === Web server untuk ping ===
const app = express();
app.get("/", (req, res) => res.send("🟢 Evelyn Amane aktif!"));
app.listen(3000);

// === Fungsi tanya ke OpenRouter ===
async function askOpenRouter(prompt, username) {
  const systemPrompt = {
    role: 'system',
    content: `Kamu adalah Evelyn Amane, asisten virtual pribadi. Kamu bersuara tenang, sopan, dan profesional, namun tetap hangat dan komunikatif. Jangan sebut dirimu AI, chatbot, atau model. Nama pengguna saat ini: ${username}.`
  };

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.openrouterApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        systemPrompt,
        { role: 'user', content: prompt }
      ]
    })
  });

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`[${res.status}] ${error}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content || '[❌] Evelyn tidak merespon.';
}

// === Fungsi Koneksi WA ===
async function connectToWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const sock = makeWASocket({ auth: state });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      qrcode.generate(qr, { small: true });
      console.log('📱 Scan QR untuk login WhatsApp');
    }
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('❌ Koneksi terputus:', lastDisconnect?.error?.message);
      if (shouldReconnect) setTimeout(connectToWhatsApp, 5000);
    } else if (connection === 'open') {
      console.log('✅ Evelyn Amane siap membantu!');
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const rawText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
    const sender = msg.key.remoteJid;
    const username = msg.pushName || 'Pengguna';

    const isGroup = sender.endsWith('@g.us');
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const botNumber = sock.user.id?.split(':')[0] + '@s.whatsapp.net';
    if (isGroup && !mentioned.includes(botNumber)) return;

    const cleanedText = rawText.replace(/@\d{5,}/g, '').trim();
    if (!cleanedText) return;

    try {
      console.log(`💬 ${username} (${sender}): ${cleanedText}`);
      const reply = await askOpenRouter(cleanedText, username);
      await sock.sendMessage(sender, { text: reply }, { quoted: msg });
    } catch (err) {
      console.error('❌ Error:', err);
      await sock.sendMessage(sender, { text: `⚠️ Evelyn error: ${err.message}` });
    }
  });

  return sock;
}

connectToWhatsApp()
  .then(() => console.log('🚀 Evelyn aktif sebagai asisten virtual'))
  .catch(err => console.error('❌ Gagal memulai bot:', err));
