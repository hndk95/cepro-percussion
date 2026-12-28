const axios = require('axios');
const crypto = require('crypto');

const CONFIRM_TTL_MS = 10 * 60 * 1000; // Tombol konfirmasi berlaku 10 menit
const PREVIEW_LIMIT = 3000; // Batas pesan Telegram 4096 karakter

const HELP = `Perintah yang tersedia:

/kirim Nama | isi pesan
   Contoh: /kirim Indra | Besok kumpul jam 7
   Beberapa orang: /kirim Indra, Azis | isi pesan
   Nomor langsung: /kirim 08123456789 | isi pesan
/kirimsemua isi pesan
   Kirim ke semua orang di sheet Data Pemain
/ceksekarang
   Jalankan pengingat jadwal sekarang
/pemain - daftar nama penerima
/status - cek koneksi WhatsApp
/id - lihat ID Telegram Anda`;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// "0812-3456" / "+62 812 3456" / "812 3456" -> "628123456"
function normalizeNumber(value) {
    const num = String(value ?? '').replace(/\D/g, '');
    if (!num) return '';
    if (num.startsWith('0')) return '62' + num.substring(1);
    return num.startsWith('62') ? num : '62' + num;
}

/**
 * Menjalankan bot Telegram yang meneruskan pesan ke WhatsApp.
 * - getPemain():             Promise<[{ nama, nomor }]>
 * - sendWhatsApp(nomor, teks): Promise, melempar error jika gagal
 * - runScheduler():          Promise<{ sent, failed, noNumber, error }>
 * - isReady():               boolean, status koneksi WhatsApp
 */
function startTelegram({
    token, adminIds, getPemain, sendWhatsApp, runScheduler, isReady,
    apiBase = 'https://api.telegram.org', sendDelayMs = 3000, pollSeconds = 30,
}) {
    const admins = new Set(adminIds.map(String));
    const pending = new Map(); // id konfirmasi -> { userId, targets, text, expires }
    let stopped = false;

    const api = async (method, params = {}) => {
        const res = await axios.post(`${apiBase}/bot${token}/${method}`, params, {
            timeout: (pollSeconds + 15) * 1000,
        });
        return res.data.result;
    };
    const reply = (chatId, text, extra = {}) => api('sendMessage', { chat_id: chatId, text, ...extra });

    async function askConfirm(chatId, userId, targets, text) {
        for (const [key, item] of pending) if (item.expires < Date.now()) pending.delete(key);

        const id = crypto.randomBytes(8).toString('hex');
        pending.set(id, { userId, targets, text, expires: Date.now() + CONFIRM_TTL_MS });

        const preview = text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}… (dipotong di pratinjau)` : text;
        const names = targets.map(t => t.nama).join(', ').slice(0, 800);
        await reply(chatId, `Kirim ke ${targets.length} penerima WhatsApp?\nPenerima: ${names}\n\n${preview}`, {
            reply_markup: {
                inline_keyboard: [[
                    { text: '✅ Kirim', callback_data: `ok:${id}` },
                    { text: '❌ Batal', callback_data: `no:${id}` },
                ]],
            },
        });
    }

    async function handleKirim(chatId, userId, args) {
        const sep = args.indexOf('|');
        const names = sep < 0 ? [] : args.slice(0, sep).split(',').map(s => s.trim()).filter(Boolean);
        const text = sep < 0 ? '' : args.slice(sep + 1).trim();
        if (!names.length || !text) {
            return reply(chatId, '❌ Format salah.\nGunakan: /kirim Nama | isi pesan');
        }

        const isNumber = (s) => /^\+?[\d\s-]{9,}$/.test(s);
        const pemain = names.every(isNumber) ? [] : await getPemain();
        const targets = new Map(); // Kunci nomor, supaya tidak terkirim dua kali
        const unknown = [];
        for (const name of names) {
            const found = isNumber(name)
                ? { nama: name, nomor: normalizeNumber(name) }
                : pemain.find(p => p.nama.toLowerCase() === name.toLowerCase());
            if (found) targets.set(found.nomor, found);
            else unknown.push(name);
        }
        if (unknown.length) {
            return reply(chatId, `❌ Tidak ada di Data Pemain: ${unknown.join(', ')}\nCek nama dengan /pemain. Belum ada pesan yang dikirim.`);
        }
        return askConfirm(chatId, userId, [...targets.values()], text);
    }

    async function handleKirimSemua(chatId, userId, text) {
        if (!text) return reply(chatId, '❌ Format salah.\nGunakan: /kirimsemua isi pesan');
        const targets = [...new Map((await getPemain()).map(p => [p.nomor, p])).values()];
        if (!targets.length) return reply(chatId, '❌ Data Pemain masih kosong.');
        return askConfirm(chatId, userId, targets, text);
    }

    async function handleCekSekarang(chatId) {
        await reply(chatId, '⏳ Mengecek jadwal dan mengirim pengingat...');
        const { sent, failed, noNumber, error } = await runScheduler();
        if (error) return reply(chatId, `❌ Gagal menjalankan pengingat: ${error}`);
        const lines = [`✅ Selesai. Terkirim: ${sent.length}${sent.length ? ` (${sent.join(', ')})` : ''}`];
        if (failed.length) lines.push(`❌ Gagal: ${failed.join(', ')}`);
        if (noNumber.length) lines.push(`⚠️ Nomor WA belum ada: ${noNumber.join(', ')}`);
        return reply(chatId, lines.join('\n'));
    }

    async function onMessage(msg) {
        const userId = String(msg.from?.id ?? '');
        const chatId = msg.chat.id;
        // Hanya chat pribadi, supaya data pemain tidak tampil di grup
        if (msg.chat.type !== 'private' || !msg.text) return;

        const match = msg.text.trim().match(/^\/(\w+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
        const command = match ? match[1].toLowerCase() : '';
        const args = (match?.[2] ?? '').trim();

        if (command === 'id') return reply(chatId, `ID Telegram Anda: ${userId}`);
        if (!admins.has(userId)) {
            return reply(chatId, '⛔ Anda belum terdaftar sebagai admin bot ini. Ketik /id untuk melihat ID Anda.');
        }

        const needsWhatsApp = ['kirim', 'kirimsemua', 'ceksekarang'].includes(command);
        if (needsWhatsApp && !isReady()) {
            return reply(chatId, '❌ WhatsApp belum terhubung. Cek terminal tempat bot berjalan.');
        }

        switch (command) {
            case 'kirim': return handleKirim(chatId, userId, args);
            case 'kirimsemua': return handleKirimSemua(chatId, userId, args);
            case 'ceksekarang': return handleCekSekarang(chatId);
            case 'pemain': {
                const names = (await getPemain()).map(p => p.nama);
                return reply(chatId, names.length ? `Penerima (${names.length}):\n${names.join('\n')}` : 'Data Pemain masih kosong.');
            }
            case 'status': return reply(chatId, isReady() ? '✅ WhatsApp terhubung.' : '❌ WhatsApp belum terhubung.');
            default: return reply(chatId, HELP);
        }
    }

    async function onCallback(query) {
        const userId = String(query.from.id);
        const [action, id] = String(query.data ?? '').split(':');
        const item = pending.get(id);
        await api('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
        if (!query.message || !admins.has(userId)) return;

        const chatId = query.message.chat.id;
        if (item && item.userId !== userId) return;
        pending.delete(id); // Sekali pakai: tekan dua kali tidak mengirim dua kali
        await api('editMessageReplyMarkup', { chat_id: chatId, message_id: query.message.message_id }).catch(() => {});

        if (!item || item.expires < Date.now()) {
            return reply(chatId, '⌛ Konfirmasi sudah dipakai atau kedaluwarsa. Ulangi perintahnya.');
        }
        if (action !== 'ok') return reply(chatId, 'Dibatalkan. Tidak ada pesan yang dikirim.');
        if (!isReady()) return reply(chatId, '❌ WhatsApp terputus. Tidak ada pesan yang dikirim.');

        const sent = [];
        const failed = [];
        for (const [i, target] of item.targets.entries()) {
            if (i > 0) await sleep(sendDelayMs); // Jeda agar tidak dianggap spam oleh WhatsApp
            try {
                await sendWhatsApp(target.nomor, item.text);
                sent.push(target.nama);
            } catch (err) {
                console.error(`❌ [Telegram] Gagal mengirim ke ${target.nama}:`, err.message);
                failed.push(`${target.nama} (${err.message})`);
            }
        }
        console.log(`[Telegram] Terkirim: ${sent.length}, gagal: ${failed.length}`);
        const lines = [`✅ Terkirim ke ${sent.length} penerima${sent.length ? `: ${sent.join(', ')}` : ''}`];
        if (failed.length) lines.push(`❌ Gagal: ${failed.join(', ')}`);
        return reply(chatId, lines.join('\n').slice(0, 4000));
    }

    async function handleUpdate(update) {
        try {
            if (update.message) await onMessage(update.message);
            else if (update.callback_query) await onCallback(update.callback_query);
        } catch (err) {
            console.error('[Telegram] Gagal memproses perintah:', err.message);
            const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
            if (chatId) await reply(chatId, `❌ Perintah gagal: ${err.message}`).catch(() => {});
        }
    }

    async function run() {
        let offset = 0;
        let started = false;
        while (!stopped) {
            try {
                if (!started) {
                    // Buang perintah lama yang menumpuk saat bot mati, supaya tidak terkirim terlambat
                    await api('deleteWebhook', { drop_pending_updates: true });
                    started = true;
                    console.log('Bot Telegram siap menerima perintah.');
                }
                const updates = await api('getUpdates', {
                    offset, timeout: pollSeconds, allowed_updates: ['message', 'callback_query'],
                });
                for (const update of updates) {
                    offset = update.update_id + 1;
                    await handleUpdate(update);
                }
            } catch (err) {
                if (stopped) break;
                const code = err.response?.status;
                if (code === 401 || code === 404) {
                    console.error('[Telegram] TELEGRAM_BOT_TOKEN salah. Bot Telegram dimatikan, bot WhatsApp tetap jalan.');
                    return;
                }
                console.error('[Telegram] Koneksi bermasalah, mencoba lagi:', err.message);
                await sleep(5000);
            }
        }
    }

    const done = run();
    return { stop: () => { stopped = true; return done; } };
}

module.exports = { startTelegram, normalizeNumber };
