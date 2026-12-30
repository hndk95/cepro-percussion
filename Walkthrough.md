# Walkthrough – Bot WhatsApp Reminder Lokal 🤖

Sistem pengingat otomatis WhatsApp sudah selesai dibuat! Bot ini bersifat lokal, 100% gratis, dan akan berjalan di komputer Anda untuk mengambil jadwal dari Google Sheet lalu mengirimkan pengingat dua kali, yaitu di H-7 dan H-1 acara.

---

## 📌 Langkah 1: Update Google Sheet Anda
1. Buka file Google Sheet Anda.
2. Buat sheet/tab baru di bagian bawah dengan nama persis: **`Data Pemain`**
3. Di sheet tersebut, isi baris pertama (header) dengan:
   - Kolom A: `Nama`
   - Kolom B: `Nomor WA`
4. Masukkan data anggota Anda. **Gunakan format `62` (contoh: `628123456789`)**. Huruf besar/kecil di nama tidak masalah, bot akan otomatis mencocokkannya.

---

## 📌 Langkah 2: Update Google Apps Script
Karena saya telah mengubah kode `AppScript_Backend.gs` untuk mendukung penarikan data dari `Data Pemain`:
1. Buka file `AppScript_Backend.gs` di VSCode/editor Anda, copy semua isinya.
2. Buka `script.google.com`, paste & timpa kode lama.
3. Lakukan **New Deployment** (Deploy → Manage Deployments → Edit ✏️ → Version: New version → Deploy).

---

### Kunci bot (wajib)
Nomor WA pemain hanya diberikan ke bot yang membawa kunci rahasia:
1. Di folder `wa-bot`, salin `.env.example` menjadi `.env` (jika belum ada), lalu isi `SHEET_BOT_KEY` dengan teks acak yang panjang.
2. Di `script.google.com`, buka **Project Settings** (⚙️) → **Script Properties** → tambahkan `BOT_KEY` dengan nilai yang sama.
3. Saat menimpa kode lama, pertahankan nilai `SPREADSHEET_ID`, `SHEET_NAME`, dan `SECRET_PIN` milik Anda.

---

## 📌 Langkah 3: Cara Menjalankan Bot WA

Bot ini berada di folder `wa-bot` yang baru saja dibuat di dalam folder proyek Anda.

1. Buka terminal (command prompt) di laptop Anda.
2. Pindah ke direktori bot:
   ```bash
   cd wa-bot
   ```
3. Jalankan bot dengan perintah:
   ```bash
   node index.js
   ```
4. Terminal akan memunculkan sebuah **QR Code besar**. Buka aplikasi WhatsApp di HP Anda (Pilih *Linked Devices* / *Perangkat Taut*) lalu **scan QR Code tersebut**.
5. Selesai! Akan muncul pesan: `Bot WhatsApp CEPRO PERCUSSION sudah siap dan terkoneksi!`.

> [!TIP]
> Biarkan jendela terminal/command prompt ini tetap terbuka (jangan ditutup). Selama terminal tidak ditutup dan laptop tidak mati, bot akan otomatis mengecek jadwal setiap pukul **14:00 siang** dan mengirim pengingat untuk acara 7 hari lagi (H-7) dan acara besok (H-1).

---

## 📌 Fitur Cek Manual (`!ceksekarang`)
Jika Anda tidak ingin menunggu hingga pukul 14:00 untuk melakukan pengetesan:
1. Pastikan bot sedang berjalan di terminal.
2. Buka WhatsApp Anda, kirim pesan ke diri Anda sendiri (atau minta salah satu teman mengirimkan pesan ke nomor bot Anda) berisi:
   **`!ceksekarang`**
3. Bot akan membalas *"Sedang mengecek jadwal..."*, lalu secara instan menjalankan fungsi pengecekan. Jika ada anggota yang jadwalnya jatuh pada H-7 atau H-1 dan belum diingatkan, pesan akan langsung dikirim ke mereka!

---

## 📌 Kirim Pesan WhatsApp dari Telegram (Opsional)
Anda mengetik perintah di Telegram, lalu penerima mendapat pesannya di WhatsApp. Bot tetap harus berjalan di laptop dan WhatsApp sudah terhubung.

1. Di Telegram, buka **@BotFather**, kirim `/newbot`, lalu salin token yang diberikan.
2. Di folder `wa-bot`, buka `.env` dan isi `TELEGRAM_BOT_TOKEN`.
3. Jalankan `node index.js`, lalu kirim `/id` ke bot Telegram Anda.
4. Isi angka tersebut ke `TELEGRAM_ADMIN_IDS` di `.env`, lalu jalankan ulang bot.

| Perintah | Fungsi |
|---|---|
| `/kirim Indra \| isi pesan` | Kirim ke satu orang (pisahkan dengan koma untuk beberapa orang, atau pakai nomor) |
| `/kirimsemua isi pesan` | Kirim ke semua orang di `Data Pemain` |
| `/ceksekarang` | Jalankan pengingat jadwal sekarang |
| `/pemain` | Lihat daftar nama penerima |
| `/status` | Cek koneksi WhatsApp |

> [!IMPORTANT]
> Jangan bagikan token atau commit file `.env`. Siapa pun yang memegang token bisa mengendalikan bot Telegram Anda.
