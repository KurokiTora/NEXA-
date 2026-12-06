# NEXA Desktop (React + Vite)

Aplikasi web untuk dosen: dashboard, daftar kelas, detail mahasiswa, edit nilai
dan feedback, serta chatbot. Memakai backend dan database yang sama dengan
aplikasi Flutter di `../frontend`.

## Menjalankan

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

Login dengan akun dosen dari seed backend:

- Email: `dosen@nexa.test`
- Password: `password123`

## Koneksi API

Default API: `http://localhost:3000`. Untuk mengarahkan ke server lain:

```bash
VITE_API_BASE_URL=http://192.168.1.10:3000 npm run dev
```

## Build

```bash
npm run build
```
