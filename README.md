# Undangan Hari Jadi

Website undangan hari jadi dengan frontend responsif, RSVP, dashboard privat, dan push notification. Menggunakan JavaScript dan Node.js, tanpa Python.

## Publish tampilan di GitHub Pages

Workflow `.github/workflows/publish-pages.yml` menyiapkan file statis dan menerbitkannya saat ada push ke branch `main`.

1. Unggah seluruh proyek ke repository GitHub, lalu pastikan branch utamanya bernama `main`.
2. Di repository, buka **Settings → Pages** dan pilih **GitHub Actions** sebagai sumber deploy.
3. Buka tab **Actions**, tunggu workflow **Publish anniversary invitation** selesai, lalu gunakan URL Pages yang ditampilkan.

Semua aset memakai path relatif agar tetap terbuka pada URL project seperti `https://username.github.io/nama-repo/`. GitHub Pages hanya meng-host file statis: tampilan, animasi bunga, dan kejutan pada kartu kenangan tetap berjalan, tetapi RSVP tidak tersimpan dan dashboard/notifikasi HP tidak tersedia tanpa backend Node.js.

## Menjalankan di Windows

1. Pasang Node.js versi 20 atau lebih baru.
2. Buka PowerShell di folder proyek.
3. Buat file konfigurasi dan ubah password admin:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   Ganti `ADMIN_PASSWORD` dengan password pribadi yang panjang (minimal 12 karakter). Jangan bagikan atau unggah file `.env`.

4. Pasang dependensi dan buat kunci VAPID untuk push notification:

   ```powershell
   npm install
   node -e "const k=require('web-push').generateVAPIDKeys(); console.log('VAPID_PUBLIC_KEY='+k.publicKey); console.log('VAPID_PRIVATE_KEY='+k.privateKey)"
   ```

   Salin kedua nilai yang dicetak ke `.env` pada baris `VAPID_PUBLIC_KEY` dan `VAPID_PRIVATE_KEY`. Ganti `VAPID_SUBJECT` dengan alamat email yang bisa dihubungi. Jaga `VAPID_PRIVATE_KEY` tetap rahasia.

5. Jalankan server:

   ```powershell
   npm start
   ```

6. Buka `http://localhost:3000` untuk undangan hari jadi, atau `http://localhost:3000/admin` untuk rekapan privat.

Data RSVP disimpan di `data/responses.jsonl`. Folder ini dikecualikan dari Git agar jawaban tetap privat.

## Mengakses dari HP di Wi-Fi yang sama

Cari alamat IPv4 komputer dengan `ipconfig`, lalu buka `http://ALAMAT-IP-KOMPUTER:3000` di HP. Komputer dan HP harus berada di Wi-Fi yang sama. Izinkan Node.js melewati Windows Firewall pada jaringan privat jika diminta. Untuk notifikasi push di HP/perangkat lain, buka halaman `/admin` dari perangkat pemilik, masuk, lalu tekan **Aktifkan notifikasi HP** dan izinkan notifikasi.

## Menerbitkan ke internet

Gunakan layanan yang mendukung aplikasi Node.js (bukan hosting statis saja). Atur start command ke `npm start`, environment variable `ADMIN_PASSWORD`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, dan `VAPID_SUBJECT`, lalu gunakan penyimpanan persisten. Arahkan `DATA_DIR` ke lokasi disk persisten yang disediakan layanan hosting; penyimpanan sementara dapat hilang saat aplikasi dimulai ulang atau di-deploy ulang. Aktifkan HTTPS di layanan hosting agar login admin dan push notification aman.

Push notification memerlukan persetujuan browser pemilik dan dukungan Push API. Di iPhone, situs perlu dibuka sebagai web app yang ditambahkan ke Home Screen (iOS/iPadOS 16.4 atau lebih baru). Tiga kartu kenangan di bagian “Satu tahun, banyak cerita” sudah disiapkan untuk foto-foto yang akan dikirim nanti.
