# NEXA

Monorepo untuk aplikasi NEXA (mahasiswa) dengan satu backend dan satu database yang dipakai bersama.

## Struktur folder

- `backend/` — REST API (Node.js + Express + MySQL/Sequelize). Sumber data utama.
- `frontend/` — Aplikasi Flutter untuk mahasiswa (mobile & web).
- `desktop/` — Aplikasi React + Vite untuk dosen (dashboard, kelas, feedback, edit nilai).

Semua client memakai **backend dan database yang sama**, jadi perubahan data di desktop akan terlihat di mobile setelah refresh/sync.

## Menjalankan backend

1. Siapkan MySQL (mis. XAMPP) dan buat database sesuai `backend/.env` (`DB_NAME`, default: `lecturer_assistant`).
2. Atur konfigurasi di `backend/.env` bila perlu.

```bash
cd backend
npm install
npm run dev
```

Backend berjalan di `http://0.0.0.0:3000` (bisa diakses dari device lain di jaringan yang sama).

## Desktop web untuk dosen (React)

```bash
cd desktop
npm install
npm run dev
```

Buka `http://localhost:5173`.

- Login dengan akun dosen dari data seed: `dosen@nexa.test` / `password123`.
- Halaman **Dashboard** menampilkan statistik kelas dan mahasiswa.
- Halaman **Classes** → pilih kelas → pilih mahasiswa untuk mengubah nama, nilai
  akhir, skor assessment, dan feedback.
- Halaman **Feedback** menampilkan semua feedback yang tersimpan di database.

API default mengarah ke `http://localhost:3000`. Untuk server lain:

```bash
VITE_API_BASE_URL=http://192.168.1.10:3000 npm run dev
```

Perubahan dari desktop langsung tersimpan ke MySQL yang sama dan akan tampil di
aplikasi mobile setelah sinkronisasi.

## Menjalankan frontend (Flutter)

```bash
cd frontend
flutter pub get
```

### Mobile (Android/iOS)

```bash
flutter run
```

Di HP fisik, buka menu **Server** di halaman login lalu isi alamat backend (contoh: `192.168.1.10:3000`) agar HP mengarah ke server yang sama.

### Flutter web (tampilan mahasiswa)

```bash
flutter run -d chrome
```

Ini hanya tampilan mahasiswa (read-only). Untuk mengubah data, gunakan aplikasi
React di folder `desktop/`.

Secara default Flutter web memakai `http://localhost:3000`. Untuk menunjuk
server lain:

```bash
flutter run -d chrome --dart-define=NEXA_API_BASE_URL=http://192.168.1.10:3000
```

## Catatan sinkronisasi

- Sumber kebenaran data ada di **MySQL** yang diakses lewat **backend**.
- Aplikasi menyimpan cache lokal (offline-first) lalu menyegarkan data dari backend.
- Perubahan dari desktop langsung dikirim ke mobile lewat WebSocket (`ws://<server>:3000/ws`), jadi data muncul tanpa reload.
- Kalau jaringan memblokir WebSocket (Wi-Fi kampus, NAT, firewall), mobile dan
  desktop mengecek `GET /meta/version` tiap 5 detik dan menyegarkan data begitu
  nomor versinya berubah. Jadi tetap tanpa reload, hanya perlu beberapa detik.
- Fallback terakhir: refresh berkala tiap 30 detik dan refresh saat aplikasi
  dibuka kembali.
- Halaman desktop juga mendengarkan event yang sama, jadi dua tab/browser dosen
  ikut ter-update otomatis.
