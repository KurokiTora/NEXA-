# NEXA Mobile — Detail Information

> Dokumen ini menjelaskan **frontend mobile NEXA** (folder `frontend/`) secara menyeluruh: produk, arsitektur, data layer, layar, desain, notifikasi, konfigurasi, pengujian, sampai batasan teknis. Disusun dari source code aktual di branch `nzfa-work` pada commit `70f00e8` — *perf(frontend): speed up startup and add skeleton loading* (5 Desember 2026) dan diverifikasi ulang pada tanggal yang sama. Commit ini membawa startup splash-first, font Poppins yang di-bundle, skeleton loading, serta perbaikan konkurensi notifikasi/auth.

| Item | Nilai |
|---|---|
| Nama produk | NEXA — Your Intelligent Academic Companion |
| Bentuk aplikasi | Aplikasi mobile mahasiswa (Flutter) |
| Nama package Dart | `mobile` |
| Versi aplikasi | `1.0.0+1` |
| Application ID Android | `com.example.mobile` |
| Bahasa pemrograman | Dart |
| UI framework | Flutter, Material 3 (`useMaterial3: true`) |
| Target utama | Android (iOS, Windows, Linux, macOS, Web juga ter-generate) |
| Pola arsitektur | Offline-first: UI ← Stream ← SQLite (Drift) ← REST API |
| State management | Provider + ChangeNotifier + StreamProvider |
| Database lokal | Drift / SQLite (`nexa_db`), schema version 2 |
| Backend | Express + Sequelize + MySQL, base URL default `http://<host>:3000` |
| Jumlah file Dart | 52 file di `lib/` (termasuk file generated `app_database.g.dart`) |
| Font | Poppins, di-bundle di `asset/fonts/` (tanpa unduhan runtime) |

---

## Status Verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Commit yang diaudit | `70f00e8` — *perf(frontend): speed up startup and add skeleton loading* (5 Desember 2026) |
| Commit sebelumnya | `6aee785` — *style(frontend): restyle By Subject section heading* (23 November 2026) |
| Tanggal verifikasi dokumen | 5 Desember 2026 |
| Flutter | 3.47.1, channel stable (revision `6655482ec0`) |
| Dart | 3.13.1 |
| `flutter analyze` | 10 temuan level **info** (`prefer_initializing_formals`), 0 warning, 0 error |
| `flutter test` | **20/20 test lulus** |
| Perubahan utama commit `70f00e8` | Splash-first bootstrap + log timing; `NexaBootstrap`; font Poppins bundled (hapus `google_fonts`); skeleton loading di Dashboard/list/detail/Chatbot; `StreamProvider<List<Course>?>`; restore sesi paralel + purge cache background; inisialisasi notifikasi idempoten/konkuren |
| File baru | `lib/widgets/states/skeletons.dart`; `asset/fonts/Poppins-{Regular,Medium,SemiBold,Bold}.ttf`; `asset/fonts/OFL.txt` |
| Working tree | Bersih, kecuali folder `docs/` (dokumen, screenshot, ERD, tools) yang belum di-commit |

---

## Daftar Isi

- Status Verifikasi
1. Ringkasan Produk
2. Teknologi dan Dependensi
3. Arsitektur
4. Struktur Direktori
5. Model Data
6. Database Lokal (Drift/SQLite)
7. Remote API
8. State Management
9. Navigasi dan Shell
10. Layar dan Fitur
11. Design System
12. Notifikasi Lokal
13. Konfigurasi dan Environment
14. Menjalankan, Build, dan Pengujian
15. Keamanan dan Privasi
16. Batasan dan Technical Debt
17. Riwayat Perubahan (Git)
18. Referensi Cepat
19. Glosarium
20. ERD (Entity Relationship Diagram)
   - 20.1 ERD Database Lokal (Drift/SQLite)
   - 20.2 ERD Backend — Inti Akademik (MySQL/Sequelize)
   - 20.3 ERD Backend — Penilaian, Kehadiran & Grading
   - 20.4 Pemetaan tabel backend → cache lokal

---

## 1. Ringkasan Produk

NEXA adalah aplikasi pendamping akademik untuk mahasiswa. Aplikasi menampilkan data akademik yang sudah di-cache di perangkat, sehingga tetap bisa dibuka saat jaringan bermasalah, lalu menyinkronkan data terbaru dari backend ketika tersedia.

Fitur utama:

1. **Login mahasiswa** menggunakan NIM/username dan password.
2. **Dashboard** berisi profil singkat, ringkasan SKS dan IP, serta daftar mata kuliah.
3. **Grade** — daftar nilai per mata kuliah dan rincian komponen nilai (Task, Attend, UTS, UAS) beserta riwayat assessment.
4. **Attendance** — rekap kehadiran (Attend, Permit, Sick, Alpha) dan riwayat per sesi.
5. **Feedback** — catatan/feedback dosen per mata kuliah.
6. **Chatbot NEXA AI** — percakapan dengan asisten akademik, mendukung perintah `/feedback`, `/attendance`, `/studyplan`, `/performance`, dan input suara (speech-to-text).
7. **Notifikasi lokal** — pengingat jadwal kelas dan notifikasi feedback baru.
8. **Mode offline** — data lama tetap tampil; sinkronisasi otomatis saat cache kedaluwarsa atau saat pull-to-refresh.
9. **Konfigurasi alamat server** dari halaman login, agar HP fisik bisa terhubung ke backend di Wi-Fi yang sama tanpa kabel USB.

---

## 2. Teknologi dan Dependensi

### 2.1 Versi Flutter/Dart

- `environment.sdk: ^3.13.1`
- `pubspec.lock` mensyaratkan Dart `>=3.13.1 <4.0.0` dan Flutter `>=3.44.0`.
- Dokumentasi internal proyek menyebut Flutter 3.47.1 / Dart 3.13.1.
- Channel Flutter: `stable` (revision `6655482ec06e547f90abf8ae7590466f4415978d` pada `.metadata`).

### 2.2 Dependensi runtime

| Package | Versi | Fungsi di NEXA |
|---|---|---|
| `flutter` | SDK | Framework UI |
| `cupertino_icons` | 1.0.9 | Ikon gaya iOS |
| `provider` | 6.1.5+1 | Dependency injection + state management |
| `http` | 1.6.0 | Klien REST API |
| `shared_preferences` | 2.5.6 | Setting non-sensitif (remember me, notifikasi, alamat server) |
| `flutter_secure_storage` | 11.2.0 | Token akses & refresh (Android Keystore / iOS Keychain) |
| `drift` | 2.35.2 | ORM/SQLite reaktif |
| `drift_flutter` | 0.3.1 | Membuka database SQLite di perangkat |
| `flutter_local_notifications` | 22.3.3 | Notifikasi lokal terjadwal |
| `timezone` | 0.11.2 | Zona waktu untuk penjadwalan notifikasi |
| `flutter_timezone` | 5.1.1 | Membaca zona waktu perangkat |
| `speech_to_text` | 7.5.0 | Dikte suara di halaman Chatbot |

**Perubahan penting:** `google_fonts` sudah **dihapus**. Poppins kini di-bundle sebagai aset (`asset/fonts/Poppins-Regular.ttf`, `Poppins-Medium.ttf`, `Poppins-SemiBold.ttf`, `Poppins-Bold.ttf`) dan didaftarkan di `pubspec.yaml` dengan weight 400/500/600/700. Konsekuensinya: frame pertama tidak menunggu unduhan font dari internet, aplikasi tetap konsisten saat offline, dan tidak ada lagi flicker font bawaan sistem sebelum Poppins termuat.

### 2.3 Dependensi development

| Package | Versi | Fungsi |
|---|---|---|
| `flutter_test` | SDK | Unit & widget test |
| `flutter_lints` | 6.0.0 | Aturan lint standar Flutter |
| `drift_dev` | 2.35.1 | Generator kode Drift |
| `build_runner` | 2.16.2 | Menjalankan code generation |

### 2.4 Platform yang ter-generate

Folder platform tersedia untuk `android`, `ios`, `linux`, `macos`, `web`, dan `windows`. Meskipun demikian, fitur notifikasi dan konfigurasi produksi saat ini paling matang di Android.

---

## 3. Arsitektur

### 3.1 Prinsip utama

NEXA memakai **offline-first**. UI **tidak pernah** memanggil API secara langsung untuk membaca data. Semua pembacaan data berasal dari database lokal Drift dalam bentuk `Stream`, sehingga UI otomatis rebuild ketika data berubah.

```
┌──────────────────────────────────────────────────────────────┐
│                          UI (Flutter)                        │
│  Splash • Login • Dashboard • Grade • Attend • Feedback      │
│  Chatbot • Detail pages • Widgets                            │
└───────────────▲───────────────────────────┬──────────────────┘
                │ Stream<List<...>>         │ aksi pengguna
                │ (Drift watch)             │ (refresh, chat, login)
┌───────────────┴───────────────────────────▼──────────────────┐
│                    NexaRepository                            │
│  watchStudent / watchCourses / watchCourse /                 │
│  watchAssessments / watchAttendance / watchFeedback /        │
│  watchSchedules / refresh / sendChatMessage                  │
└───────────────▲───────────────────────────┬──────────────────┘
                │ baca/tulis SQLite         │ HTTP + token
┌───────────────┴──────────────┐  ┌─────────▼──────────────────┐
│  NexaLocalDataSource (Drift) │  │  NexaApi                   │
│  tabel students, courses,    │  │  • HttpNexaApi (default)   │
│  assessments, attendance,    │  │  • MockNexaApi (opsional)  │
│  feedback, class_schedules   │  └─────────┬──────────────────┘
└──────────────────────────────┘            │
                                  ┌─────────▼──────────────────┐
                                  │  Backend Express + MySQL   │
                                  │  + Groq (chatbot)          │
                                  └────────────────────────────┘
```

### 3.2 Composition root (`lib/main.dart`)

Sejak perubahan working tree terbaru, aplikasi memakai pola **splash-first bootstrap**: frame pertama langsung menampilkan splash bermerek, sementara storage, plugin, database, dan pemulihan sesi berjalan di belakangnya. Tujuannya menghilangkan layar putih/blank saat cold start.

Urutan startup:

1. `main()` memulai `Stopwatch` lalu `WidgetsFlutterBinding.ensureInitialized()`.
2. `main()` **langsung** memanggil `runApp(const NexaBootstrap())` — tidak ada `await` sebelum frame pertama.
3. `NexaBootstrap` (StatefulWidget) membuat future `_initialize()` sekali di `initState`, lalu menampilkan `SplashPage(initialization: ..., onFinished: ...)`.
4. `_initialize()` menjalankan pekerjaan berat:
   - `SecureTokenStorage.hasSession()` dimulai **paralel** (tidak menunggu SharedPreferences).
   - `SettingsStorage.create()` (SharedPreferences).
   - `AppDatabase()` (Drift/SQLite).
   - Memilih `MockNexaApi` (`NEXA_USE_MOCK=true`) atau `HttpNexaApi` (default).
   - Membuat `NexaRepository` dengan API, local data source, dan token storage.
   - Membuat `NexaNotificationService`, lalu `initialize()` dijalankan **background** dengan `unawaited(...)` agar timezone/channel tidak menahan splash.
   - Menunggu hasil probe sesi, lalu membuat `AuthState` dan memanggil `auth.restore(hasSession: ...)`.
   - Membuat `SyncState`.
5. Setelah service siap **dan** animasi splash selesai, `NexaBootstrap` membangun `MultiProvider` + `MaterialApp` dengan `home: auth.isLoggedIn ? MainShell() : LoginPage()`.
6. Jika bootstrap gagal, splash tetap tampil dan error dicetak; peluncuran berikutnya mencoba lagi.

Timing dicetak ke log di semua build mode (termasuk release) dengan prefix `[NEXA boot]` dan `[NEXA splash]`, misalnya:

```
I/flutter: [NEXA boot] engine binding ready (release) @ 0 ms
I/flutter: [NEXA boot] session probe started @ 1 ms
I/flutter: [NEXA splash] animation started @ 0 ms
I/flutter: [NEXA boot] settings ready @ 120 ms
I/flutter: [NEXA boot] database + api + repository ready @ 180 ms
I/flutter: [NEXA boot] notification setup started (background) @ 181 ms
I/flutter: [NEXA splash] brand animation done, waiting for bootstrap @ 500 ms
I/flutter: [NEXA boot] auth restore done (logged out) @ 540 ms
I/flutter: [NEXA boot] bootstrap complete @ 541 ms
I/flutter: [NEXA splash] bootstrap ready @ 542 ms
I/flutter: [NEXA splash] hand-over @ 642 ms
I/flutter: [NEXA boot] first frame rendered @ 660 ms
```

Provider yang tersedia di seluruh aplikasi:

| Provider | Tipe | Isi |
|---|---|---|
| `NexaRepository` | `Provider` | Akses data dan sinkronisasi |
| `NexaNotificationService` | `Provider` | Notifikasi lokal |
| `AuthState` | `ChangeNotifierProvider` | Status login, remember me, alamat server |
| `SyncState` | `ChangeNotifierProvider` | Status refresh dan error terakhir |
| `Student?` | `StreamProvider` | Profil mahasiswa dari Drift (`initialData: null`) |
| `List<Course>?` | `StreamProvider` | Daftar mata kuliah dari Drift (`initialData: null`) |

Nilai `null` pada `List<Course>?` sengaja dipakai sebagai sinyal **“database lokal belum mengirim snapshot pertama”**, sehingga layar bisa membedakan “masih loading” dari “sudah termuat tetapi kosong” dan menampilkan skeleton, bukan empty state.

`MaterialApp` memakai `navigatorKey` global (agar notifikasi bisa membuka halaman), `debugShowCheckedModeBanner: false`, judul `NEXA`, tema dari `_buildTheme()` (`useMaterial3: true`, `fontFamily: 'Poppins'`, transisi halaman fade-through/Cupertino), dan `home` yang ditentukan status login.

### 3.3 Alur data saat login

```
LoginPage
  └─ AuthState.login(nim, password, rememberMe)
       ├─ NexaApi.login() -> {accessToken, refreshToken}
       ├─ _awaitBackgroundPurge()          (tunggu purge cache yang masih berjalan)
       ├─ NexaRepository.clearLocalData()  (buang data akun sebelumnya)
       ├─ SecureTokenStorage.saveTokens()
       ├─ SettingsStorage.setRememberMe()
       └─ status = loggedIn, notifyListeners()
  └─ Navigator.pushReplacement(MainShell)
       └─ DashboardPage.initState()
            └─ SyncState.refreshIfStale()
                 └─ NexaRepository.refresh()
                      ├─ GET /student/me
                      ├─ GET /student/courses
                      └─ saveSnapshot() dalam satu transaksi SQLite
                           └─ Stream Drift memancarkan data baru ke semua layar
```

Saat aplikasi dibuka, `AuthState.restore(hasSession: ...)` hanya memulihkan sesi jika token tersimpan **dan** `remember_me` aktif. Jika token ada tetapi remember me mati, token dihapus dan cache dibersihkan **di background** (`_backgroundPurge`) supaya splash tidak menunggu database besar. `login()` dan `logout()` memanggil `_awaitBackgroundPurge()` sebelum `clearLocalData()` agar dua operasi purge tidak saling balapan.

### 3.4 Alur data saat refresh/pull-to-refresh

1. `SyncState.refresh()` mencegah refresh ganda (`_isRefreshing`).
2. Menyimpan signature feedback yang sudah ada (hanya jika cache sudah pernah terisi).
3. `NexaRepository.refresh()` mengambil snapshot dengan token; jika token ditolak, otomatis mencoba `POST /auth/refresh` satu kali lalu mengulang.
4. Snapshot disimpan **atomik** ke SQLite: jika gagal di tengah jalan, cache lama tetap utuh.
5. Feedback baru dibandingkan dengan signature lama, lalu `notifyNewFeedback()`.
6. Pengingat kelas didaftarkan ulang dari cache.
7. Error disimpan di `lastError` dan dikembalikan ke pemanggil.

### 3.5 Tabel tanggung jawab layer

| Layer | File | Tanggung jawab |
|---|---|---|
| Entry/composition | `lib/main.dart` | Membangun dependency, provider, tema, routing awal |
| Config | `lib/core/app_config.dart` | Mode mock, base URL, timeout, TTL cache |
| Error | `lib/core/errors.dart` | Hierarki `NexaException` |
| Storage | `lib/core/storage/*` | Token aman dan setting non-sensitif |
| Service | `lib/core/services/nexa_notification_service.dart` | Izin, channel, penjadwalan notifikasi |
| Local DB | `lib/data/local/*` | Schema Drift, query reaktif, transaksi snapshot |
| Model | `lib/data/models/*` | Model domain + parsing JSON |
| Remote | `lib/data/remote/*` | Kontrak API, HTTP client, mock |
| Repository | `lib/data/repositories/nexa_repository.dart` | Satu sumber kebenaran untuk UI |
| State | `lib/state/*` | `AuthState`, `SyncState` |
| UI | `lib/page/*`, `lib/widgets/*` | Layar, navigasi, komponen visual |
| Style | `lib/style/*` | Token warna dan tipografi |

---

## 4. Struktur Direktori

```
frontend/
├── android/                  Konfigurasi Android (manifest, Gradle, ikon)
├── ios/                      Konfigurasi iOS
├── linux/ macos/ web/ windows/  Platform lain
├── asset/
│   ├── fonts/
│   │   ├── Poppins-Regular.ttf   (weight 400)
│   │   ├── Poppins-Medium.ttf    (weight 500)
│   │   ├── Poppins-SemiBold.ttf  (weight 600)
│   │   ├── Poppins-Bold.ttf      (weight 700)
│   │   └── OFL.txt               (lisensi SIL Open Font License)
│   └── image/
│       ├── bg_login.png
│       ├── Nexa_Logo.png
│       ├── Nexa_Mark.png
│       └── subject/
│           ├── AI.png  BasDat.png  JK.png  OS.png
│           └── Pemmob.png  Pemweb.png  Statistika.png
├── docs/
│   ├── detail-redesign-context.md   Konteks redesign Grade/Attend
│   ├── NEXA-Mobile-Detail.md        Dokumen ini
│   ├── NEXA-Mobile-Detail.docx      Versi Word dari dokumen ini
│   ├── screenshots/                 Screenshot tiap layar (lihat bagian 10)
│   ├── erd/                         Diagram ERD PNG (lihat bagian 20)
│   └── tools/                       Skrip erd_gen.py dan md_to_docx.py
├── lib/
│   ├── main.dart
│   ├── core/
│   │   ├── app_config.dart
│   │   ├── errors.dart
│   │   ├── services/nexa_notification_service.dart
│   │   └── storage/
│   │       ├── secure_token_storage.dart
│   │       └── settings_storage.dart
│   ├── data/
│   │   ├── local/
│   │   │   ├── app_database.dart
│   │   │   ├── app_database.g.dart   (generated)
│   │   │   ├── mappers.dart
│   │   │   └── nexa_local_data_source.dart
│   │   ├── models/
│   │   │   ├── auth_session.dart
│   │   │   ├── class_schedule.dart
│   │   │   ├── course.dart
│   │   │   ├── course_details.dart
│   │   │   ├── feedback_alert.dart
│   │   │   ├── performance_summary.dart
│   │   │   └── student.dart
│   │   ├── remote/
│   │   │   ├── http_nexa_api.dart
│   │   │   ├── mock_nexa_api.dart
│   │   │   └── nexa_api.dart
│   │   └── repositories/nexa_repository.dart
│   ├── page/
│   │   ├── splash.dart
│   │   ├── login.dart
│   │   ├── forgot_password.dart
│   │   ├── main_shell.dart
│   │   ├── bottom_navidation.dart
│   │   ├── tab_navigation.dart
│   │   ├── dashboard.dart
│   │   ├── grade.dart
│   │   ├── grade_detail.dart
│   │   ├── attend.dart
│   │   ├── attend_detail.dart
│   │   ├── feedback.dart
│   │   ├── feedback_detail.dart
│   │   └── chatbot.dart
│   ├── state/
│   │   ├── auth_state.dart
│   │   └── sync_state.dart
│   ├── style/
│   │   ├── color_style.dart
│   │   └── text_style.dart
│   └── widgets/
│       ├── course_avatar.dart
│       ├── course_list_screen.dart
│       ├── course_palette.dart
│       ├── course_score_row.dart
│       ├── detail_parts.dart
│       ├── nexa_mark.dart
│       ├── subject_data.dart        (data contoh legacy, tidak dipakai)
│       ├── subject_row.dart
│       └── states/
│           ├── empty_state.dart
│           ├── error_banner.dart
│           ├── refresh_helper.dart
│           ├── skeletons.dart       (skeleton loading Dashboard/list/detail)
│           └── status_popup.dart
├── test/                     Unit & widget test
├── pubspec.yaml
├── pubspec.lock
├── analysis_options.yaml
└── README.md
```

---

## 5. Model Data

### 5.1 `Student`

| Field | Tipe | Keterangan |
|---|---|---|
| `nim` | `String` | Primary key di database lokal |
| `name` | `String` | Nama mahasiswa |
| `sksSemester` | `int` | Total SKS semester aktif |
| `sksTotal` | `int` | Total SKS kumulatif |
| `ipSemester` | `double` | IP semester |
| `ipCumulative` | `double` | IP kumulatif |
| `lastFetched` | `DateTime?` | Waktu fetch terakhir (UTC) |

### 5.2 `Course`

| Field | Tipe | Contoh | Keterangan |
|---|---|---|---|
| `id` | `int` | `1` | ID dari server (bukan auto-increment lokal) |
| `name` | `String` | `Pemrograman Mobile` | Nama mata kuliah |
| `code` | `String` | `IT301` | Kode mata kuliah |
| `colorIndex` | `int` | `0` | Indeks palet pastel (modulo 6) |
| `grade` | `int` | `88` | Nilai akhir |
| `letter` | `String` | `A`, `B+` | Huruf mutu |
| `taskScore` | `int` | `80` | Nilai komponen tugas |
| `attendScore` | `int` | `99` | Nilai komponen kehadiran |
| `utsScore` | `int` | `100` | Nilai UTS |
| `uasScore` | `int` | `99` | Nilai UAS |
| `attendPercent` | `int` | `99` | Persentase kehadiran |
| `attendCount` | `int` | `16` | Jumlah hadir |
| `permitCount` | `int` | `2` | Jumlah izin |
| `sickCount` | `int` | `1` | Jumlah sakit |
| `alphaCount` | `int` | `0` | Jumlah alpa |
| `lastFetched` | `DateTime?` | — | Waktu fetch terakhir |

### 5.3 `CourseBundle`

Satu mata kuliah beserta seluruh data detailnya, persis seperti respons API:

- `Course course`
- `List<Assessment> assessments`
- `List<AttendanceLog> attendance`
- `List<FeedbackNote> feedback`
- `List<ClassSchedule> schedules` (dari key `schedule` atau `schedules`)

### 5.4 Detail akademik

**`Assessment`**

| Field | Tipe | Keterangan |
|---|---|---|
| `title` | `String` | Nama tugas/assessment |
| `status` | `AssessmentStatus` | `onTime`, `late`, `missing` |
| `score` | `int?` | `null` bila tidak submit |

**`AttendanceLog`**

| Field | Tipe | Keterangan |
|---|---|---|
| `title` | `String` | Nama sesi/pertemuan |
| `status` | `AttendanceStatus` | `attend`, `permit`, `sick`, `alpha` |

**`FeedbackNote`**

| Field | Tipe | Keterangan |
|---|---|---|
| `title` | `String` | Judul feedback |
| `body` | `String` | Isi feedback |

### 5.5 `ClassSchedule`

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `int` | ID dari server; fallback `courseId * 100 + position` |
| `courseId` | `int` | Relasi ke course |
| `courseName` | `String` | Didenormalisasi untuk notifikasi |
| `room` | `String` | Ruang kelas |
| `dayOfWeek` | `int` | `1` Senin … `7` Minggu |
| `startMinutes` | `int` | Menit sejak tengah malam (08:30 = 510) |
| `endMinutes` | `int` | Menit sejak tengah malam |

Utilitas: `nextStart()`, `nextReminder(minutesBefore: 30)`, `startLabel`, `endLabel`. Parsing menerima `dayOfWeek`/`day` berupa angka atau nama hari (Inggris/Indonesia), serta `start`/`startMinutes`/`startTime` berupa `"08:30"`, `"8"`, atau `510`.

### 5.6 `PerformanceSummary`

Dihitung dari daftar `Course` dan dipakai bersama oleh Dashboard, Grade, Attend, Feedback, dan Chatbot:

- `hasData`
- `averageGrade` — rata-rata `grade` seluruh course, dibulatkan
- `averageAttendance` — rata-rata `attendPercent`
- `totalAttend`, `totalPermit`, `totalSick`, `totalAlpha`
- `label`:
  - `NO DATA` jika tidak ada course
  - `EXCELLENT` jika rata-rata ≥ 85
  - `GOOD` jika ≥ 70
  - `FAIR` jika < 70

Catatan: rata-rata **tidak** berbobot SKS.

### 5.7 `FeedbackAlert`

Representasi feedback baru untuk notifikasi:

- `courseId`, `courseName`, `note`
- `signature` = `"$courseId|$title|$body"` — dipakai untuk mendeteksi feedback yang benar-benar baru.

### 5.8 `AuthSession`

- `accessToken`
- `refreshToken`

---

## 6. Database Lokal (Drift/SQLite)

### 6.1 Konfigurasi

- Nama database: `nexa_db` (via `driftDatabase(name: 'nexa_db')`).
- `schemaVersion = 2`.
- Migrasi v1 → v2 membuat tabel `class_schedules`.
- `PRAGMA foreign_keys = ON` dijalankan di `beforeOpen` agar `ON DELETE CASCADE` bekerja.
- Kode generated: `lib/data/local/app_database.g.dart` (dibuat dengan `dart run build_runner build --delete-conflicting-outputs`).

### 6.2 Skema tabel

| Tabel Drift | Nama SQLite | Primary key | Relasi |
|---|---|---|---|
| `Students` | `students` | `nim` | — |
| `Courses` | `courses` | `id` | — |
| `Assessments` | `assessments` | `id` autoincrement | `course_id` → `courses.id`, cascade |
| `AttendanceLogs` | `attendance_logs` | `id` autoincrement | `course_id` → `courses.id`, cascade |
| `FeedbackNotes` | `feedback_notes` | `id` autoincrement | `course_id` → `courses.id`, cascade |
| `ClassSchedules` | `class_schedules` | `id` | `course_id` → `courses.id`, cascade |

Kolom penting:

- `courses.last_fetched` dan `students.last_fetched` menyimpan UTC millis.
- `assessments.status`, `attendance_logs.status` menyimpan nama enum (`onTime`, `late`, `missing`, `attend`, `permit`, `sick`, `alpha`).
- `position` menyimpan urutan dari server agar tampilan konsisten.
- `class_schedules.course_name` didenormalisasi agar penjadwalan notifikasi tidak perlu join.

### 6.3 Operasi baca reaktif

| Method | Query |
|---|---|
| `watchStudent()` | `SELECT * FROM students LIMIT 1` (single or null) |
| `watchCourses()` | semua course, `ORDER BY id ASC` |
| `watchCourse(id)` | course berdasarkan id (single or null) |
| `watchAssessments(courseId)` | assessment per course, `ORDER BY position ASC` |
| `watchAttendance(courseId)` | attendance per course, `ORDER BY position ASC` |
| `watchFeedback(courseId)` | feedback per course, `ORDER BY position ASC` |
| `watchAllSchedules()` | semua jadwal |
| `getAllSchedules()` | one-shot untuk scheduler notifikasi |

### 6.4 Operasi tulis

`saveSnapshot({student, courses, fetchedAtMillis})` berjalan dalam **satu transaksi**:

1. Hapus seluruh `students`, lalu insert student baru.
2. Hapus seluruh `assessments`, `attendance_logs`, `feedback_notes`, `class_schedules`.
3. Jika daftar course kosong: hapus semua `courses`, selesai.
4. Hapus course yang sudah tidak ada di server (`id NOT IN (...)`).
5. Batch upsert `courses`.
6. Batch insert assessments, attendance, feedback, dan class schedules.
7. Commit; stream listener diberi tahu sekali setelah commit.

`clearAll()` menghapus seluruh isi tabel (dipakai saat logout atau ganti akun).

### 6.5 Cache staleness

- `oldestFetchedMillis()` mengambil `last_fetched` paling lama dari tabel `courses`.
- Cache dianggap basi jika belum ada data atau `now - oldest > 15 menit` (`AppConfig.cacheTtl`).
- `refreshIfStale()` hanya memanggil jaringan jika cache basi.

---

## 7. Remote API

### 7.1 Kontrak endpoint

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| `POST` | `/auth/login` | Tidak | `{nim, password}` | `{accessToken, refreshToken}` |
| `POST` | `/auth/refresh` | Tidak | `{refreshToken}` | `{accessToken, refreshToken}` |
| `GET` | `/student/me` | Bearer | — | `{nim, name, sksSemester, sksTotal, ipSemester, ipCumulative}` |
| `GET` | `/student/courses` | Bearer | — | Array course lengkap (lihat di bawah) |
| `POST` | `/chatbot/message` | Bearer | `{message}` | `{reply}` atau `{success, data:{reply}}` |
| `GET` | `/health` | Tidak | — | Status backend (dipakai untuk cek manual) |

Bentuk satu elemen `/student/courses`:

```json
{
  "id": 1,
  "name": "Pemrograman Mobile",
  "code": "IT301",
  "colorIndex": 0,
  "grade": 88,
  "letter": "A",
  "taskScore": 80,
  "attendScore": 99,
  "utsScore": 100,
  "uasScore": 99,
  "attendPercent": 99,
  "attendCount": 16,
  "permitCount": 2,
  "sickCount": 1,
  "alphaCount": 0,
  "assessments": [
    {"title": "Meeting 1 Assignment", "status": "onTime", "score": 80}
  ],
  "attendance": [
    {"title": "Class Meeting 1", "status": "attend"}
  ],
  "feedback": [
    {"title": "Feedback Mid-Term Task", "body": "..."}
  ],
  "schedule": [
    {"id": 10, "dayOfWeek": 1, "start": "08:00", "end": "09:40", "room": "Ruang 1.01"}
  ]
}
```

Nilai status yang valid:

- `assessments.status`: `onTime` | `late` | `missing`
- `attendance.status`: `attend` | `permit` | `sick` | `alpha`
- `schedule.dayOfWeek`: `1` (Senin) … `7` (Minggu)

### 7.2 Perilaku `HttpNexaApi`

- Header JSON: `Content-Type: application/json`.
- Header terautentikasi: `Authorization: Bearer <accessToken>` + `Accept: application/json`.
- Login:
  - `400`/`401` → `AuthFailure`.
  - `404` → `ServerFailure` dengan pesan khusus bahwa alamat tersebut bukan NEXA API (biasanya Apache di port 80).
  - `5xx`/status tak terduga → `ServerFailure`.
- Refresh: `400`/`401` → `UnauthorizedFailure`.
- `fetchSnapshot`: `/student/me` dan `/student/courses` dijalankan paralel dengan `Future.wait`.
- Chatbot:
  - `401` → `UnauthorizedFailure`.
  - Non-2xx → `ServerFailure` berisi pesan error backend (`error` atau `message`).
  - Menerima dua bentuk respons: `{"reply": "..."}` atau `{"success": true, "data": {"reply": "..."}}`.
  - Reply kosong → `ServerFailure('Chatbot returned an empty reply')`.
- Semua respons didecode sebagai UTF-8.

### 7.3 Pemilihan base URL dan fallback

Kandidat alamat dicoba berurutan:

1. Alamat yang disimpan pengguna dari halaman login (`preferredBaseUrl`).
2. Alamat yang terakhir berhasil (`_currentBaseUrl`).
3. Daftar default platform:
   - Web: `http://localhost:3000`
   - Android: `http://127.0.0.1:3000`, lalu `http://10.0.2.2:3000`
   - Platform lain: `http://localhost:3000`, lalu `http://127.0.0.1:3000`
4. Override `NEXA_API_BASE_URL` (jika diisi, hanya alamat itu yang dipakai).

Aturan timeout:

| Situasi | Timeout |
|---|---|
| Request normal | 15 detik |
| Kandidat fallback (probe) | 5 detik |
| Chatbot | 45 detik (menunggu backend → Groq) |

Setelah satu alamat berhasil menjawab, client “mengunci” alamat itu (`_baseConfirmed = true`) agar request berikutnya tidak memprobe semua kandidat. Jika alamat tersebut gagal, status dikunci ulang dan semua kandidat diprobe lagi.

### 7.4 Mock API

`MockNexaApi` dipakai jika `--dart-define=NEXA_USE_MOCK=true`.

- Latency default 700 ms.
- `simulateOffline` (hardcoded `false` di `AppConfig`) membuat semua panggilan melempar `NetworkFailure`.
- Login menerima kredensial non-kosong dan membuat token `mock-access-<timestamp>` / `mock-refresh-<timestamp>`.
- Snapshot berisi mahasiswa `Nexa User` (NIM mengikuti input login, 24 SKS semester, 500 SKS total, IP 3.89/3.90) dan 7 mata kuliah contoh.
- Setiap course mock memiliki 6 assessment, 6 attendance, 2 feedback, dan 1 jadwal kelas.
- Chatbot mock menjawab perintah `/feedback`, `/attendance`, `/studyplan`, `/performance`, dan fallback umum.

### 7.5 Hierarki error

| Tipe | Arti | Perilaku UI |
|---|---|---|
| `NetworkFailure` | Tidak ada koneksi/timeout | Data cache tetap tampil; dialog “server sibuk” saat refresh |
| `AuthFailure` | NIM/password salah | Banner “Login Failed” |
| `UnauthorizedFailure` | Token ditolak dan refresh gagal | Logout paksa, kembali ke Login |
| `ServerFailure` | 5xx, respons rusak, atau error backend | Dialog refresh / pesan error |

Semua turunan `NexaException` membawa `message` yang bisa ditampilkan.

---

## 8. State Management

### 8.1 `AuthState` (`ChangeNotifier`)

| Anggota | Keterangan |
|---|---|
| `status` | `loggedOut` / `loggedIn` |
| `isLoggedIn` | Getter status |
| `rememberMe` | Nilai checkbox terakhir |
| `canConfigureServer` | `true` hanya jika API adalah `HttpNexaApi` |
| `serverBaseUrl` | Alamat server tersimpan, sudah dinormalisasi |
| `setServerBaseUrl(raw)` | Simpan ke SharedPreferences + panggil `preferBaseUrl` |
| `restore({bool? hasSession})` | Pulihkan sesi hanya jika token ada **dan** remember me aktif. `hasSession` opsional agar pembacaan secure storage bisa dimulai paralel saat bootstrap. Jika token ada tetapi remember me mati: hapus token, lalu purge cache di background (`_backgroundPurge`) |
| `_awaitBackgroundPurge()` | Menunggu purge background selesai sebelum login/logout agar tidak ada dua purge yang balapan |
| `login(...)` | Login, tunggu purge background, bersihkan data akun lama, simpan token, simpan remember me |
| `logout()` | Hapus token, tunggu purge background, hapus seluruh cache, set `loggedOut` |

### 8.2 `SyncState` (`ChangeNotifier`)

| Anggota | Keterangan |
|---|---|
| `isRefreshing` | Sedang refresh |
| `lastError` | `NexaException?` terakhir |
| `refresh()` | Sinkronisasi penuh; return error atau `null` |
| `refreshIfStale()` | Refresh hanya jika cache basi |
| `syncClassReminders()` | Daftarkan ulang pengingat dari cache |
| `cachedSchedules()` | Jadwal dari cache (untuk test) |

### 8.3 Sumber data di UI

- `context.watch<Student?>()` dan `context.watch<List<Course>?>()` membaca `StreamProvider`. Nilai `null` berarti database lokal belum mengirim snapshot pertama; daftar kosong (`[]`) berarti data sudah termuat tetapi memang tidak ada course.
- `context.select<SyncState, bool>((s) => s.isRefreshing)` hanya rebuild saat status sync berubah.
- Halaman detail memakai `StreamBuilder` langsung ke `NexaRepository` karena butuh stream per course.
- Dashboard memakai flag `_bootstrapping` sampai stale-check/sync pertama selesai, lalu mengombinasikannya dengan `List<Course>?` untuk memutuskan kapan skeleton ditampilkan.
- `CourseListScreen` menerima `isLoading` dari halaman Grade/Attend/Feedback; skeleton juga otomatis tampil saat `courses.isEmpty && isSyncing` agar empty state tidak berkedip di antara loading dan hasil sync.

---

## 9. Navigasi dan Shell

### 9.1 Peta rute

```
SplashPage
├─ (sudah login) → MainShell
└─ (belum login) → LoginPage
                   ├─ ForgotPasswordPage (push)
                   └─ (login sukses) → MainShell (pushReplacement)

MainShell (IndexedStack, 5 tab)
├─ 0 DashboardPage
│   ├─ AttendDetailPage(courseId)
│   ├─ GradeDetailPage(courseId)
│   ├─ FeedbackDetailPage(courseId)
│   └─ Logout → LoginPage (pushAndRemoveUntil)
├─ 1 GradePage → GradeDetailPage(courseId)
├─ 2 ChatbotPage → (chip) pindah tab Grade/Feedback
├─ 3 FeedbackPage → FeedbackDetailPage(courseId)
└─ 4 AttendPage → AttendDetailPage(courseId)

Notifikasi feedback → FeedbackDetailPage(courseId)
```

### 9.2 `MainShell`

- Menyimpan 5 halaman dalam `IndexedStack` agar state (scroll, chat, input) tidak hilang saat pindah tab.
- `TickerMode(enabled: i == _index)` memause animasi di tab tersembunyi.
- `MediaQuery.removePadding(removeBottom: true)` mencegah padding ganda karena bottom bar sudah menangani safe area.
- Bottom bar disembunyikan saat keyboard terbuka (`viewInsets.bottom > 0`).
- `MainTabScope` (InheritedWidget) memberi akses `MainTabScope.select(context, index)` untuk pindah tab tanpa push route.

### 9.3 Bottom navigation (`AppBottomNav`)

- 5 item: Home, Grade, Chatbot, Feedback, Attend.
- Tinggi bar 70 dp, bola 54 dp, notch 62 dp.
- Animasi ~550 ms:
  - take-off: squash lalu stretch,
  - flight: spring horizontal (damping 14, stiffness 140) + parabola vertikal,
  - notch lama mengecil, notch baru muncul saat mendarat,
  - landing: squash + overshoot,
  - ikon cross-fade dengan rotasi/scale,
  - haptic ringan pada 79% animasi.
- Menghormati `MediaQuery.disableAnimations` (langsung pindah tanpa animasi).
- Tap pada tab aktif tidak melakukan apa-apa.
- Animasi bisa diinterupsi; bola melanjutkan dari posisi terakhir.
- Setiap target memiliki `Semantics(button: true, selected: ...)`.

### 9.4 Deep link notifikasi

`navigatorKey` global memungkinkan `_openNotification(payload)` membuka halaman dari mana saja. Saat ini hanya payload `feedback:<courseId>` yang ditangani. Payload `class:<courseId>:<scheduleId>` dihasilkan oleh penjadwalan kelas, tetapi belum ada handler yang membuka halaman terkait.

---

## 10. Layar dan Fitur

### 10.1 Splash (`splash.dart`)

Splash kini **bukan lagi layar 5 detik yang menahan startup**. Animasi merek berjalan singkat (~0,5 detik) dan splash tetap terlihat sampai `initialization` (bootstrap data layer + sesi) selesai, lalu fade-out 0,1 detik.

| Rentang | Animasi |
|---|---|
| 0–12% | Mark “X” muncul (scale + fade) |
| 12–38% | Mark membesar; warna navy “membanjiri” layar |
| 38–52% | Banjir warna memudar; wordmark NEXA muncul |
| 52–66% | Tagline “Your Intelligent Academic Companion” fade + slide |
| 50–92% | Garis loading terisi dari kiri ke kanan |
| setelah 100% | Menunggu `initialization` selesai, lalu fade-out 100 ms |

Detail teknis:

- `SplashPage` menerima `Future<void> initialization` dan `VoidCallback onFinished`.
- Dua `AnimationController`: `_controller` (500 ms, animasi merek) dan `_exitController` (100 ms, fade-out).
- Saat controller utama selesai, `_finish()` menunggu `initialization`; jika gagal, splash tetap tampil (tidak ada halaman tujuan).
- Setelah future selesai dan fade-out selesai, `onFinished()` dipanggil; `NexaBootstrap` mengganti seluruh tree dengan `MainShell` atau `LoginPage`.
- Log timing memakai prefix `[NEXA splash]`.

Screenshot: `docs/screenshots/01_splash_mark.png` dan `docs/screenshots/02_splash_wordmark.png`.

![Splash — mark](screenshots/01_splash_mark.png)

![Splash — wordmark](screenshots/02_splash_wordmark.png)

### 10.2 Login (`login.dart`)

Screenshot: `docs/screenshots/03_login.png`.

![Login](screenshots/03_login.png)

Komponen:

- Background `asset/image/bg_login.png` full-screen.
- Logo NEXA lebar 170.
- Field **NIM / Username** dengan ikon person.
- Field **Password** dengan toggle visibility.
- Checkbox **Remember me** (default dari `SettingsStorage`).
- Link **Forgot Password**.
- Tombol **LOGIN** (menampilkan spinner saat loading).
- Tombol **Atur alamat server (Wi-Fi)** / label server tersimpan, hanya muncul jika memakai `HttpNexaApi`.

Validasi dan error:

- NIM/password kosong → banner “Login Failed / Invalid Student ID or Password”.
- `AuthFailure` → banner yang sama.
- `NetworkFailure` → dialog “Server tidak terjangkau” dengan opsi Refresh dan Server.
- `ServerFailure` → dialog “Server tidak sesuai” dengan pesan dari backend.
- Error lain → dialog “Please refresh the page”.

Dialog alamat server:

- Menerima `192.168.1.10`, `192.168.1.10:3000`, atau URL lengkap.
- Menambahkan `http://` dan port `3000` otomatis jika tidak ditulis.
- Tombol **Reset** mengembalikan ke kandidat default.
- Alamat disimpan di SharedPreferences (`server_base_url`).

### 10.3 Forgot Password (`forgot_password.dart`)

Screenshot: `docs/screenshots/04_forgot_password.png` (langkah 1), `docs/screenshots/04b_forgot_password_step2.png` (langkah 2), dan `docs/screenshots/04c_forgot_password_step3.png` (langkah 3).

![Forgot Password — langkah 1](screenshots/04_forgot_password.png)

![Forgot Password — langkah 2](screenshots/04b_forgot_password_step2.png)

![Forgot Password — langkah 3](screenshots/04c_forgot_password_step3.png)

Alur 3 langkah yang saat ini **disimulasikan di UI** (belum ada endpoint backend):

1. Masukkan email → tombol **Send Email Verify**. Email kosong memunculkan banner “Email Not Found”.
2. Layar “Check your inbox…” → tombol **I've Verified, Continue**.
3. Masukkan **New Password** dan **Rewrite Password** → tombol **Back To Login**.

Transisi antar langkah memakai `AnimatedSwitcher` 200 ms. Tombol back mengembalikan ke langkah sebelumnya atau menutup halaman.

### 10.4 Dashboard (`dashboard.dart`)

Screenshot: `docs/screenshots/05_dashboard.png` (atas) dan `docs/screenshots/06_dashboard_courses.png` (setelah scroll).

![Dashboard](screenshots/05_dashboard.png)

![Dashboard — daftar course](screenshots/06_dashboard_courses.png)

Urutan konten:

1. **Header**: logo NEXA (120 dp), tombol notifikasi on/off, avatar.
2. **Profil**: avatar besar, nama mahasiswa, badge NIM.
3. **Ringkasan akademik 2×2**:
   - SKS Semester (`sksSemester`)
   - SKS Kumulatif (`sksTotal`)
   - IP Semester (`ipSemester`, 2 desimal)
   - IP Kumulatif (`ipCumulative`, 2 desimal)
   - Nilai kosong ditampilkan `/-`.
4. **Performance By Subject**: pill navy.
5. **Daftar course** (`SubjectActionRow`) dengan 3 aksi cepat:
   - ikon `account_box_outlined` → Attendance detail
   - ikon `workspace_premium_outlined` → Grade detail
   - ikon `chat_outlined` → Feedback detail
6. **Tombol LOGOUT** merah dengan dialog konfirmasi.

Perilaku:

- Saat halaman dibuka, `refreshIfStale()` dijalankan setelah frame pertama.
- `_bootstrapping` tetap `true` sampai stale-check/sync pertama selesai.
- Selama profil belum ada **dan** masih bootstrapping, nama/NIM serta 4 kartu akademik diganti skeleton (`SkeletonBox`, `AcademicCardSkeleton`) agar tidak sempat menampilkan `-`.
- Daftar course memakai `ActionRowSkeleton` saat `List<Course>?` masih `null` atau cache kosong sedang diisi sync; empty state baru muncul setelah data benar-benar termuat dan kosong.
- Jika notifikasi aktif, izin OS diminta (no-op bila sudah pernah dijawab).
- Error sync hanya ditampilkan jika sesi kedaluwarsa atau cache kosong; jika offline tetapi ada cache, UI tetap tenang.
- Pull-to-refresh memanggil `refreshWithFeedback`.
- Toggle notifikasi menampilkan SnackBar: off, on + reminder terjadwal, atau izin ditolak.
- Logout membatalkan semua notifikasi, menghapus token + cache, lalu kembali ke Login.

### 10.5 Grade list (`grade.dart`)

Screenshot: `docs/screenshots/07_grade_list.png`.

![Grade list](screenshots/07_grade_list.png)

Memakai `CourseListScreen` bersama:

- Judul **My Grades**.
- Subjudul “Track your learning progress and achievement”.
- Kartu ringkasan “Currently on average” dengan nilai rata-rata (atau `-`).
- Header **By Subject**: ikon `layers_outlined` navy 24 dp, teks “By Subject” 18 dp w600 navy, lalu garis tipis (`Border` 80%) mengisi sisa lebar.
- Saat `List<Course>?` masih `null`, nilai kartu diganti `SkeletonBox` dan daftar memakai 3 `ScoreRowSkeleton`.
- Daftar `CourseScoreRow`.

### 10.6 Attend list (`attend.dart`)

Screenshot: `docs/screenshots/09_attend_list.png`.

![Attend list](screenshots/09_attend_list.png)

- Judul **My Attendance**.
- Subjudul “Track your class attendance and stay consistent”.
- Kartu ringkasan “Overall Attendance” dengan persentase rata-rata (atau `-`).
- Baris 4 kotak: Attend, Permit, Sick, Alpha (total dari semua course), masing-masing dengan ikon dan warna status.
- Saat data belum termuat, 4 kotak diganti `StatBoxSkeleton` dan daftar memakai `ScoreRowSkeleton`.
- Daftar `CourseScoreRow`.

### 10.7 Feedback list (`feedback.dart`)

Screenshot: `docs/screenshots/11_feedback_list.png`.

![Feedback list](screenshots/11_feedback_list.png)

- Judul **Feedback**.
- Kartu ringkasan memakai `PerformanceSummary.label` (`EXCELLENT`/`GOOD`/`FAIR`/`NO DATA`) dengan ukuran font 24.
- Daftar `CourseScoreRow`.

### 10.8 `CourseListScreen` (layout bersama)

- `Scaffold` putih + `SafeArea`.
- `RefreshIndicator` + `SingleChildScrollView` (selalu bisa scroll).
- Judul 28 bold, subjudul 13 navy.
- Parameter baru `isLoading` (dipakai Grade/Feedback/Attend) menandakan snapshot lokal pertama belum tiba.
- `showSkeleton = isLoading || (courses.isEmpty && isSyncing)` — skeleton tetap tampil selama sync pertama mengisi cache kosong, sehingga empty state tidak berkedip.
- Kartu ringkasan biru muda (`Secondary`): avatar lingkaran navy berisi ikon sekolah, label, nilai besar (atau `SkeletonBox` saat loading), teks “Great Progress! Keep it up!”.
- Slot `extra` opsional (dipakai Attend untuk 4 kotak).
- Header “By Subject” (bukan pill navy lagi): ikon `layers_outlined` navy, teks 18 dp w600 navy, dan hairline `Container` setinggi 1.2 dp berwarna `Border` dengan alpha 0.8.
- Jika `showSkeleton` → 3 × `ScoreRowSkeleton`.
- Jika daftar kosong dan tidak loading → `EmptyState` “No courses yet. Pull down to refresh.”.

### 10.9 `CourseScoreRow`

Satu baris course:

- Thumbnail mapel (`CourseAvatar`) atau kotak pastel fallback.
- Nama course (1 baris, ellipsis) + kode.
- Nilai angka.
- Badge huruf mutu: hijau (`Success`) jika huruf diawali `A`, selain itu peach dengan teks cokelat `#8B4A2B`.
- Chevron kanan.
- Border abu-abu 1.5, radius 16.

### 10.10 Grade detail (`grade_detail.dart`)

Screenshot: `docs/screenshots/08_grade_detail.png`.

![Grade detail](screenshots/08_grade_detail.png)

Sumber data:

- `repo.watchCourse(courseId)` → `Stream<Course?>`
- `repo.watchAssessments(courseId)` → `Stream<List<Assessment>>`

Struktur:

1. `DetailTopBar` — panah back kiri, nama course di tengah.
2. `BigNumberCard` — label “Grade”, angka besar.
3. `StatBoxRow` — 4 kotak: Task (hijau), Attend (biru), UTS (peach), UAS (pink).
4. Judul “Assignment Assessment”.
5. Daftar `StatusRow`:
   - `onTime` → “On-Time, <score>”, tone success
   - `late` → “Late, <score>”, tone average
   - `missing` → “Didn't Submit”, tone fail

State:

- **Loading**: `DetailSkeleton` (blok besar + 4 kotak + 5 baris).
- **Course null**: `EmptyState` “This course is not available yet.”.
- **List kosong**: `EmptyState` “There is no grade available for this course yet.”.
- **Normal**: konten di atas.

### 10.11 Attend detail (`attend_detail.dart`)

Screenshot: `docs/screenshots/10_attend_detail.png`.

![Attend detail](screenshots/10_attend_detail.png)

Sumber data:

- `repo.watchCourse(courseId)`
- `repo.watchAttendance(courseId)`

Struktur:

1. `DetailTopBar`.
2. `BigNumberCard` — “Attendance”, `<persen>%`.
3. `StatBoxRow` — 4 kotak dengan ikon:
   - Attend (hijau, `check_box_rounded`)
   - Permit (biru, `edit_document`)
   - Sick (peach, `edit_calendar_rounded`)
   - Alpha (pink, `disabled_by_default_rounded`)
4. Judul “History Attendance”.
5. Daftar `StatusRow`:
   - `attend` → success
   - `permit` → info
   - `sick` → average
   - `alpha` → fail

State loading/empty sama seperti Grade detail.

### 10.12 Feedback detail (`feedback_detail.dart`)

Screenshot: `docs/screenshots/12_feedback_detail.png`.

![Feedback detail](screenshots/12_feedback_detail.png)

- `DetailTopBar` + judul “Assignment Assessment”.
- Setiap feedback berupa kartu biru muda radius 14:
  - ikon `rate_review_outlined` merah,
  - judul feedback,
  - isi feedback dengan line-height 1.5.
- State loading: jika salah satu dari stream course/notes masih `ConnectionState.waiting`, tampil 2 × `FeedbackNoteSkeleton` (kartu biru dengan baris teks abu-abu).
- Jika course `null`: `EmptyState` “This course is not available yet.”.
- Jika notes kosong: `EmptyState` “There is no feedback available for this course yet.”.

### 10.13 Chatbot (`chatbot.dart`)

Screenshot: `docs/screenshots/13_chatbot.png`, `docs/screenshots/14_chatbot_commands.png`, dan `docs/screenshots/15_chatbot_reply.png`.

![Chatbot](screenshots/13_chatbot.png)

![Chatbot — panel perintah](screenshots/14_chatbot_commands.png)

![Chatbot — balasan](screenshots/15_chatbot_reply.png)

Layout:

1. **Kartu performa** biru muda: avatar sekolah navy, label performa (`EXCELLENT`/`GOOD`/`FAIR`/`NO DATA`), “Your Performance”, dua chip:
   - “Your Grade” → pindah ke tab Grade (index 1)
   - “Your Feedback” → pindah ke tab Feedback (index 3)
2. **Pill navy** “Chatbot Conversation”.
3. **Daftar pesan** (`ListView.builder`):
   - pesan bot: bubble teal `#9DD9D0`, avatar NEXA mark,
   - pesan user: bubble `#EAF7F3` dengan border `#8FC9BD`, avatar person,
   - lebar maksimum 68% layar,
   - indikator “NEXA sedang mengetik...” dengan spinner.
4. **Panel perintah** (drop-up) muncul saat tombol MENU ditekan atau user mengetik `/`:
   - `/feedback` — analisis feedback dosen,
   - `/attendance` — analisis kehadiran,
   - `/studyplan` — saran belajar dan target nilai,
   - `/performance` — analisis nilai dan tren.
   - Kartu muncul satu per satu dari bawah ke atas (520 ms).
   - Tinggi panel dibatasi agar tidak overflow saat keyboard terbuka.
5. **Input bar**:
   - tombol MENU (teal `#4A9A8E`),
   - `TextField` (hint “Type something here ........” / “Listening...”),
   - tombol mikrofon (speech-to-text),
   - tombol kirim.

Saat `List<Course>?` masih `null`, label performa di kartu atas diganti `SkeletonBox` (130 × 22) sampai snapshot lokal pertama tiba.

Perilaku chat:

- Pesan langsung ditambahkan ke daftar; pesan bot sementara “NEXA sedang mengetik...”.
- Memanggil `NexaRepository.sendChatMessage(text)` (token refresh otomatis).
- Error dipetakan menjadi balasan bot berbahasa Indonesia:
  - sesi berakhir → minta login ulang,
  - tidak ada koneksi → periksa jaringan,
  - `NexaException` lain → “Maaf, <message>. Coba lagi ya.”,
  - error tak terduga → “Maaf, NEXA AI sedang tidak bisa dihubungi.”.
- Auto-scroll ke bawah setelah kirim/balas.
- Riwayat chat disimpan di state halaman; tetap hidup selama `MainShell` (pindah tab), tetapi hilang saat aplikasi ditutup.

Speech-to-text:

- Memakai `speech_to_text` dengan mode dictation, partial results, `listenFor` 2 menit, `pauseFor` 4 detik.
- Hasil suara **ditambahkan** ke teks yang sudah diketik; tidak langsung mengirim.
- Jika izin mikrofon ditolak atau audio error, muncul SnackBar.
- Mikrofon berhenti otomatis saat pesan dikirim.

---

## 11. Design System

### 11.1 Palet warna (`lib/style/color_style.dart`)

| Token | Hex | Pemakaian |
|---|---|---|
| `AppColor.Primary` | `#00245D` | Navy utama: teks judul, ikon, bottom bar |
| `AppColor.Secondary` | `#CAE5FD` | Kartu besar biru muda |
| `AppColor.Background` | `#FFFFFF` | Background halaman |
| `AppColor.TextPrimary` | `#00245D` | Teks utama |
| `AppColor.TextSecondary` | `#FFFFFF` | Teks di atas navy |
| `AppColor.TextBody` | `#000000` | Teks isi |
| `AppColor.TextSucces` | `#2B8B3C` | Teks status sukses |
| `AppColor.TextFail` | `#FF0207` | Teks status gagal |
| `AppColor.TextAverage` | `#FF7C09` | Teks status warning |
| `AppColor.TextInfo` | `#1D6FE0` | Teks status info |
| `AppColor.Success` | `#ABF3BB` | Background status baik |
| `AppColor.Fail` | `#FF9E9E` | Background status buruk |
| `AppColor.Average` | `#FDF3B8` | Background status warning |
| `AppColor.Info` | `#BFDBFF` | Background status info |
| `AppColor.SuccessBorder` | `#3FBF63` | Border/ikon sukses |
| `AppColor.FailBorder` | `#F05A5A` | Border/ikon gagal |
| `AppColor.AverageBorder` | `#F2C230` | Border/ikon warning |
| `AppColor.InfoBorder` | `#4C93F2` | Border/ikon info |
| `AppColor.Border` | `#D1D6DB` | Border kartu |
| `AppColor.SubjectPurple` | `#E4D6FF` | Pastel mapel |
| `AppColor.SubjectBlue` | `#DDEAFF` | Pastel mapel |
| `AppColor.SubjectPink` | `#FCE8EF` | Pastel mapel |
| `AppColor.SubjectPeach` | `#FFF0EA` | Pastel mapel |
| `AppColor.SubjectGreen` | `#DDF8EA` | Pastel mapel |
| `AppColor.SubjectYellow` | `#FFF4D9` | Pastel mapel |

Warna khusus chatbot (lokal di `chatbot.dart`, agar `color_style.dart` tetap bersih):

| Konstanta | Hex | Fungsi |
|---|---|---|
| `_botBubble` | `#9DD9D0` | Bubble bot |
| `_userBubble` | `#EAF7F3` | Bubble user |
| `_userBubbleBorder` | `#8FC9BD` | Border bubble user |
| `_menuTeal` | `#4A9A8E` | Tombol MENU, ikon mic/send |

### 11.2 Tipografi (`lib/style/text_style.dart`)

Semua memakai **Poppins** yang di-bundle di `asset/fonts/` dan didaftarkan di `pubspec.yaml` (weight 400, 500, 600, 700). Tidak ada lagi pemuatan font dari jaringan (`google_fonts` sudah dihapus).

| Token | Ukuran | Weight | Pemakaian |
|---|---|---|---|
| `AppTextStyles.fontFamily` | — | — | Konstanta `'Poppins'`, dipakai juga oleh `ThemeData.fontFamily` |
| `AppTextStyles.heading` | 24 | Bold | Judul besar / angka |
| `AppTextStyles.subheading` | 18 | w600 | Subjudul, nama course |
| `AppTextStyles.body` | 16 | Normal | Teks isi |
| `AppTextStyles.report` | 16 | w400 | Teks laporan |
| `AppTextStyles.button` | 16 | w600 | Label tombol |

Semua token adalah `static TextStyle` `const` (bukan hasil `GoogleFonts.poppins()`). Banyak komponen menurunkan ukuran dengan `copyWith(fontSize: ...)` (10–28) agar sesuai konteks. `ThemeData` juga menetapkan `fontFamily: AppTextStyles.fontFamily`, sehingga widget yang tidak memakai token tetap memakai Poppins.

Lisensi font: SIL Open Font License, disertakan di `asset/fonts/OFL.txt`.

### 11.3 Aset

| Aset | Fungsi |
|---|---|
| `asset/fonts/Poppins-Regular.ttf` | Poppins weight 400 (di-bundle) |
| `asset/fonts/Poppins-Medium.ttf` | Poppins weight 500 (di-bundle) |
| `asset/fonts/Poppins-SemiBold.ttf` | Poppins weight 600 (di-bundle) |
| `asset/fonts/Poppins-Bold.ttf` | Poppins weight 700 (di-bundle) |
| `asset/fonts/OFL.txt` | Lisensi SIL Open Font License untuk Poppins |
| `asset/image/Nexa_Logo.png` | Wordmark NEXA (splash, login, dashboard) |
| `asset/image/Nexa_Mark.png` | Mark “X” (splash, avatar bot) |
| `asset/image/bg_login.png` | Background login & forgot password |
| `asset/image/subject/Pemmob.png` | Thumbnail Pemrograman Mobile |
| `asset/image/subject/JK.png` | Jaringan Komputer |
| `asset/image/subject/AI.png` | Kecerdasan Buatan |
| `asset/image/subject/BasDat.png` | Basis Data |
| `asset/image/subject/OS.png` | Sistem Operasi |
| `asset/image/subject/Pemweb.png` | Pemrograman Web |
| `asset/image/subject/Statistika.png` | Statistika |

`CourseAvatar` mencocokkan nama course persis dengan peta aset di atas; nama yang tidak dikenal memakai kotak pastel dari `courseColor(colorIndex)`.

### 11.4 Radius, spacing, dan pola visual

- Kartu ringkasan: radius 20–24.
- Bar/pill: radius 25.
- Baris course: radius 16, border 1.5.
- Status row: radius 10, border 1.2.
- Kotak statistik: radius 12.
- Tombol utama: radius 6–8.
- Dialog: radius 14.
- Padding halaman list: 20–24 dp; detail: 20 dp.
- Jarak antar section: 16–24 dp.

### 11.5 Aturan responsif

- Target aman: lebar 320–360 dp.
- `BigNumberCard` memakai `FittedBox` agar angka besar tidak overflow.
- `StatBox` memakai `FittedBox` untuk nilai dan label.
- Nama course memakai `maxLines: 1` + `TextOverflow.ellipsis`.
- Baris status memberi batas maksimum 150 dp untuk teks status.
- Panel perintah chatbot menghitung tinggi maksimum dari ukuran layar, keyboard, dan safe area.

### 11.6 Pemetaan status

**Grade/assessment**

| Status | Teks | Tone | Warna |
|---|---|---|---|
| `onTime` | `On-Time, <score>` | success | hijau |
| `late` | `Late, <score>` | average | kuning |
| `missing` | `Didn't Submit` | fail | merah |

**Attendance**

| Status | Teks | Tone | Warna |
|---|---|---|---|
| `attend` | `Attend` | success | hijau |
| `permit` | `Permit` | info | biru |
| `sick` | `Sick` | average | kuning |
| `alpha` | `Alpha` | fail | merah |

---

## 12. Notifikasi Lokal

### 12.0 Inisialisasi konkuren (baru)

- `initialize()` sekarang idempoten dan aman dipanggil dari beberapa tempat bersamaan.
- Panggilan pertama menyimpan future di `_initializing`; panggilan berikutnya mengembalikan future yang sama (`_initializing ??= _doInitialize()`), sehingga setup plugin/timezone/channel hanya berjalan sekali.
- `_doInitialize()` selalu mengosongkan `_initializing` di blok `finally`, termasuk saat gagal.
- `scheduleClassReminders()` dan `notifyNewFeedback()` memanggil `_ensureInitialized()`: jika setup masih berjalan, mereka **menunggu** future tersebut alih-alih langsung `return` dan melewatkan notifikasi.
- Di `main.dart`, setup notifikasi dimulai di background dengan `unawaited(...)`; pemanggil yang datang lebih awal (mis. sync pertama) tetap mendapatkan jadwalnya.

### 12.1 Kanal Android

| Channel ID | Nama | Deskripsi | Importance |
|---|---|---|---|
| `nexa_class_reminders` | Class Reminders | Reminders for upcoming classes | High |
| `nexa_feedback` | Feedback Alerts | Notifications when new lecturer feedback is available | High |

### 12.2 Izin

- Android 13+: `POST_NOTIFICATIONS` diminta lewat `requestNotificationsPermission()`.
- iOS/macOS: alert, badge, sound.
- Web: dianggap selalu `true` (fitur tidak benar-benar dipakai).
- Izin tidak diminta saat inisialisasi; hanya saat `requestPermission()` dipanggil.

### 12.3 Pengingat kelas

- Default **30 menit sebelum kelas**.
- Dihitung dari `ClassSchedule.nextReminder()`.
- Jika waktu pengingat sudah lewat, dijadwalkan minggu depan.
- `zonedSchedule` dengan `matchDateTimeComponents: dayOfWeekAndTime` → berulang setiap minggu.
- `AndroidScheduleMode.inexactAllowWhileIdle` agar tidak memerlukan izin exact alarm dan tetap tampil saat perangkat idle.
- Semua pengingat lama dibatalkan (`cancelAllPendingNotifications`) sebelum mendaftarkan ulang, mencegah duplikasi.
- ID notifikasi: `100000 + (courseId * 500 + id % 500)`.
- Payload: `class:<courseId>:<scheduleId>`.
- Judul: “Pengingat Jadwal Kelas”.
- Body: “Kelas <nama> dimulai dalam 30 menit di <ruang>. (<jam>)”.

### 12.4 Notifikasi feedback baru

- Hanya dikirim jika cache sebelumnya sudah ada (mencegah spam saat sinkronisasi pertama).
- Signature feedback dibandingkan sebelum dan sesudah refresh.
- Satu notifikasi per feedback baru.
- ID deterministik: `200000 + (hash(signature) % 100000)`.
- Payload: `feedback:<courseId>`.
- Judul: “Feedback baru: <nama course>”.
- Body: judul feedback.
- Tap notifikasi membuka `FeedbackDetailPage` untuk course tersebut.

### 12.5 Zona waktu

- `tz.initializeTimeZones()`.
- Zona waktu perangkat dibaca via `FlutterTimezone`; jika gagal, fallback `Asia/Jakarta`.

---

## 13. Konfigurasi dan Environment

### 13.1 Dart define

| Flag | Default | Fungsi |
|---|---|---|
| `NEXA_USE_MOCK` | `false` | `true` → memakai `MockNexaApi` |
| `NEXA_API_BASE_URL` | kosong | Override base URL (contoh `http://192.168.1.10:3000`) |

Contoh:

```bash
# Backend asli
flutter run

# Data contoh offline
flutter run --dart-define=NEXA_USE_MOCK=true

# HP fisik ke backend di Wi-Fi
flutter run --dart-define=NEXA_API_BASE_URL=http://192.168.1.10:3000
```

### 13.2 Konstanta penting

| Konstanta | Nilai |
|---|---|
| `AppConfig.defaultPort` | `3000` |
| `AppConfig.cacheTtl` | 15 menit |
| `AppConfig.requestTimeout` | 15 detik |
| `AppConfig.chatTimeout` | 45 detik |
| `AppConfig.probeTimeout` | 5 detik |
| `AppConfig.mockSimulateOffline` | `false` (hardcoded) |

### 13.3 Penyimpanan setting

| Key SharedPreferences | Isi |
|---|---|
| `remember_me` | bool |
| `notifications_enabled` | bool (default `true`) |
| `server_base_url` | String alamat server ternormalisasi |

Token tidak pernah disimpan di SharedPreferences.

### 13.4 Kredensial demo backend

Dari `backend/README.md`:

- NIM: `253100000000`
- Password: `password123`

---

## 14. Menjalankan, Build, dan Pengujian

### 14.1 Prasyarat

- Flutter SDK (Dart ≥ 3.13.1).
- Backend NEXA berjalan di port 3000 (kecuali memakai mode mock).
- Untuk Android: emulator atau HP dengan USB debugging/Wi-Fi.

### 14.2 Perintah umum

```bash
cd frontend
flutter pub get
flutter run                  # Android default
flutter run -d windows       # Windows
flutter run -d chrome        # Web
flutter analyze
flutter test
dart run build_runner build --delete-conflicting-outputs
```

### 14.3 Konfigurasi Android

- `applicationId`: `com.example.mobile` (masih placeholder, perlu diganti sebelum rilis).
- `minSdk`/`targetSdk`: mengikuti nilai Flutter.
- Java/Kotlin target: 17.
- `isCoreLibraryDesugaringEnabled = true` + `desugar_jdk_libs:2.1.4` (dibutuhkan `flutter_local_notifications`).
- `android:usesCleartextTraffic="true"` agar HTTP ke backend lokal diizinkan.
- Izin:
  - `INTERNET`
  - `RECEIVE_BOOT_COMPLETED`
  - `POST_NOTIFICATIONS`
  - `VIBRATE`
  - `RECORD_AUDIO`
- Receiver notifikasi: `ScheduledNotificationReceiver` dan `ScheduledNotificationBootReceiver` (re-register setelah reboot/update).
- Query `android.speech.RecognitionService` agar plugin STT bisa menemukan recognizer di Android 11+.
- Release build saat ini memakai **debug signing config** (TODO di Gradle).

### 14.4 Test yang tersedia

| File | Jumlah | Cakupan |
|---|---|---|
| `test/bottom_nav_test.dart` | 2 | Animasi bottom nav berpindah tab dan bisa diinterupsi |
| `test/class_schedule_test.dart` | 5 | Parsing hari/jam, `nextStart`, `nextReminder`, skip ke minggu depan, parsing `schedule` bersarang di `CourseBundle` |
| `test/empty_state_test.dart` | 1 | `EmptyState` menampilkan ikon dan pesan |
| `test/http_nexa_api_chat_test.dart` | 4 | Kontrak `POST /chatbot/message`, bearer token, envelope `data.reply`, error backend, `401` → `UnauthorizedFailure` |
| `test/mock_nexa_api_test.dart` | 5 | Login mock, snapshot, validasi token, simulasi offline |
| `test/model_parsing_test.dart` | 3 | Parsing `CourseBundle`, list opsional, `Student` |

Total **20 test**, semuanya lulus per 5 Desember 2026. Perintah: `flutter test`.

---

## 15. Keamanan dan Privasi

| Aspek | Implementasi |
|---|---|
| Token akses/refresh | `flutter_secure_storage` (Keystore/Keychain), key `nexa_access_token`, `nexa_refresh_token` |
| Data non-sensitif | SharedPreferences (remember me, notifikasi, alamat server) |
| Data akademik | SQLite lokal (tidak terenkripsi di level aplikasi) |
| Logout | Token dihapus, seluruh cache dihapus, notifikasi dibatalkan |
| Ganti akun | `clearLocalData()` sebelum menyimpan sesi baru |
| Password | Tidak pernah disimpan |
| Transport | HTTP cleartext diizinkan untuk backend lokal; belum ada TLS/pinning |
| Sesi | Access token + refresh token; refresh otomatis satu kali saat 401 |
| Remember me | Jika tidak dicentang, sesi dan cache dibuang saat aplikasi dibuka lagi |
| Notifikasi | Payload hanya berisi ID course/schedule, bukan data sensitif |

Risiko yang perlu diperhatikan:

1. `usesCleartextTraffic="true"` membuat trafik bisa disadap di jaringan yang tidak tepercaya.
2. Database SQLite tidak dienkripsi; siapa pun dengan akses root/backup bisa membaca data akademik.
3. `JWT_SECRET` backend memiliki default development; harus diganti di produksi.
4. Release APK masih ditandatangani dengan debug key.

---

## 16. Batasan dan Technical Debt

1. **Application ID placeholder** — `com.example.mobile` dan namespace yang sama; harus diganti sebelum publikasi.
2. **Release signing** — masih memakai debug signing.
3. **HTTP cleartext** — belum HTTPS; tidak ada certificate pinning.
4. **Forgot password simulasi** — tidak ada endpoint reset password; langkah verifikasi email dan simpan password hanya di UI.
5. **Riwayat chat tidak persisten** — hilang saat aplikasi ditutup; hanya bertahan selama `MainShell` hidup.
6. **Payload notifikasi kelas belum ditangani** — `_openNotification` hanya menangani `feedback:<courseId>`.
7. **Jadwal kelas dari backend masih kosong** — backend README menyebut tabel timetable belum ada, sehingga `schedule` dikembalikan `[]`; fitur pengingat belum punya data nyata.
8. **Log boot selalu aktif** — `debugPrint` timing `[NEXA boot]`/`[NEXA splash]` ikut tercetak di release; berguna untuk profiling tetapi idealnya dibungkus flag debug.
9. **`subject_data.dart` legacy** — berisi data contoh statis dan tidak dipakai lagi; duplikasi dengan seed mock.
10. **Snapshot penuh tanpa pagination** — semua course + assessment + attendance + feedback diunduh sekaligus; bisa berat jika data besar.
11. **Belum ada i18n** — campuran teks Indonesia dan Inggris.
12. **Belum ada dark mode** — hanya light theme.
13. **Rata-rata tidak berbobot SKS** — `PerformanceSummary` memakai rata-rata sederhana.
14. **Refresh otomatis hanya di Dashboard** — tab lain mengandalkan pull-to-refresh.
15. **Tidak ada retry/backoff eksponensial** — hanya fallback kandidat base URL.
16. **Web notification no-op** — `kIsWeb` langsung return.
17. **Aksesibilitas belum diaudit menyeluruh** — `Semantics` baru dipasang di bottom navigation.
18. **`Course.fromJson` mewajibkan `grade` dan `letter`** — backend harus selalu mengirim keduanya.
19. **`AppTextStyles` berupa `static TextStyle` yang bisa dimutasi** — sebaiknya `static final`/immutable.
20. **Tidak ada enkripsi database lokal**.

---

## 17. Riwayat Perubahan (Git)

22 commit terakhir di branch `nzfa-work`:

| Commit | Tanggal | Ringkasan |
|---|---|---|
| `70f00e8` | 2026-12-05 | Percepat startup: splash-first bootstrap, Poppins bundled, session probe paralel, purge/notifikasi di background, skeleton loading |
| `6aee785` | 2026-11-23 | Restyle heading “By Subject” (ikon + garis tipis, bukan pill navy) |
| `a659dae` | 2026-11-22 | Menghubungkan chatbot mobile ke backend Groq |
| `5818f6d` | — | Akses backend lewat Wi-Fi tanpa kabel USB |
| `a60de94` | — | Dikte pesan chat dengan speech-to-text |
| `de2545a` | — | Dokumentasi konteks redesign Grade/Attend + launch config |
| `18c3c5b` | — | Test parsing jadwal dan reminder |
| `029f210` | — | Bottom nav animasi + tab tetap hidup |
| `d3a9f84` | — | Cache jadwal kelas + notifikasi lokal |
| `a962e47` | — | Smoke test model & database backend |
| `198bea2` | — | Model Sequelize, seed, REST API backend |
| `9cdd808` | — | Ignore file `.env` lokal |
| `4a17e7d` | — | Redesign halaman detail Grade/Attend dan splash |
| `cdbf33f` | — | Thumbnail mapel |
| `8303ad2` | — | Offline-first data layer, splash, chatbot, test |
| `043f3e6` | — | Perbaikan floating button |
| `77e0a6e` | — | Perbaikan login, forgot password, error/empty state, popup konfirmasi |
| `ae9ef92` | — | Slicing awal aplikasi mobile NEXA |
| `ca09cb6` | — | Pemisahan frontend dari branch backend |
| `204fc65` | — | Perbaikan instalasi |
| `2c4dd0f` | — | Folder backend |
| `1cb3c01` | — | Kerangka awal |

---

## 18. Referensi Cepat

### 18.1 File kunci

| Kebutuhan | File |
|---|---|
| Startup & provider | `lib/main.dart` |
| Konfigurasi | `lib/core/app_config.dart` |
| API | `lib/data/remote/http_nexa_api.dart` |
| Repository | `lib/data/repositories/nexa_repository.dart` |
| Database | `lib/data/local/app_database.dart` |
| Query lokal | `lib/data/local/nexa_local_data_source.dart` |
| Auth | `lib/state/auth_state.dart` |
| Sync | `lib/state/sync_state.dart` |
| Notifikasi | `lib/core/services/nexa_notification_service.dart` |
| Tema | `lib/style/color_style.dart`, `lib/style/text_style.dart` |
| Font | `asset/fonts/Poppins-*.ttf` + `pubspec.yaml` bagian `fonts:` |
| Skeleton loading | `lib/widgets/states/skeletons.dart` |
| Screenshot | `docs/screenshots/` |
| ERD | `docs/erd/` (lihat bagian 20) |
| Shell & navigasi | `lib/page/main_shell.dart`, `lib/page/bottom_navidation.dart` |
| Chatbot | `lib/page/chatbot.dart` |
| Referensi desain | Figma “NEXA AI ASSISTANCE PLATFORM” — `https://www.figma.com/design/dPxil4mqaCLArjrdgDiZXx/NEXA_AI-ASSISTANCE-PLATFORM` |

### 18.2 Ringkasan endpoint

```
POST /auth/login          {nim, password}       -> {accessToken, refreshToken}
POST /auth/refresh        {refreshToken}        -> {accessToken, refreshToken}
GET  /student/me          Bearer                -> profil mahasiswa
GET  /student/courses     Bearer                -> daftar course + detail
POST /chatbot/message     Bearer {message}      -> {reply}
GET  /health              —                     -> status server
```

### 18.3 Status implementasi fitur

| Fitur | Status |
|---|---|
| Login + remember me | Selesai |
| Konfigurasi alamat server | Selesai |
| Dashboard profil & ringkasan | Selesai |
| Daftar Grade / Attend / Feedback | Selesai |
| Detail Grade / Attend | Selesai (dengan skeleton & empty state) |
| Detail Feedback | Selesai (skeleton `FeedbackNoteSkeleton` + empty state) |
| Skeleton loading awal | Selesai (Dashboard, list, detail, Chatbot) |
| Font offline | Selesai (Poppins bundled) |
| Startup splash-first | Selesai (`NexaBootstrap`) |
| Chatbot + perintah | Selesai |
| Speech-to-text | Selesai |
| Notifikasi pengingat kelas | Selesai secara kode; menunggu data jadwal backend |
| Notifikasi feedback baru | Selesai |
| Offline-first + cache TTL | Selesai |
| Refresh token otomatis | Selesai |
| Forgot password | Simulasi UI |
| Dark mode / i18n | Belum |

---

## 19. Glosarium

| Istilah | Arti |
|---|---|
| **Offline-first** | Pola di mana UI membaca dari cache lokal dan sinkronisasi jaringan berjalan di belakang |
| **Snapshot** | Satu paket respons backend berisi profil mahasiswa + semua course dan detailnya |
| **Drift** | Library ORM/SQLite untuk Dart dengan query reaktif |
| **Stream** | Aliran data reaktif; UI rebuild saat nilai baru dipancarkan |
| **TTL** | Time-to-live; batas umur cache (15 menit) |
| **Tone** | Kombinasi warna fill/border/text untuk status |
| **Assessment** | Tugas/evaluasi dalam satu mata kuliah |
| **Feedback** | Catatan dosen untuk mahasiswa pada suatu mata kuliah |
| **Deep link notifikasi** | Membuka halaman tertentu saat notifikasi diketuk |
| **Mock API** | Implementasi API palsu dengan data contoh untuk pengembangan tanpa backend |

---

## 20. ERD (Entity Relationship Diagram)

Bagian ini memuat empat diagram:

1. **ERD database lokal** (Drift/SQLite) — yang benar-benar dibaca UI setiap hari.
2. **ERD backend inti akademik** (MySQL/Sequelize) — sumber kebenaran data kampus.
3. **ERD backend assessment & submission** — assessment → assignment → submission → score.
4. **ERD backend attendance & grading** — attendance → grading → course result.

Database lokal hanyalah **cache** dari sebagian tabel backend; ia tidak memiliki semua entitas (misalnya tidak ada `users`, `enrollments`, `submissions`). Pemetaan lengkapnya ada di bagian 20.4.

> Diagram dihasilkan oleh `docs/tools/erd_gen.py` (Pillow, tanpa Graphviz). Regenerasi dari root repo: `python frontend/docs/tools/erd_gen.py`. Dokumen Word dihasilkan oleh `docs/tools/md_to_docx.py` dari Markdown ini.

### 20.1 ERD Database Lokal (Drift/SQLite)

![ERD database lokal Drift](erd/erd_local.png)

**Tabel dan kolom**

| Tabel | Primary key | Kolom penting | Foreign key / catatan |
|---|---|---|---|
| `students` | `nim` (TEXT) | `name`, `sks_semester`, `sks_total`, `ip_semester`, `ip_cumulative`, `last_fetched` | Berdiri sendiri; hanya satu baris profil aktif |
| `courses` | `id` (INTEGER, id server) | `name`, `code`, `color_index`, `grade`, `letter`, `task_score`, `attend_score`, `uts_score`, `uas_score`, `attend_percent`, `attend_count`, `permit_count`, `sick_count`, `alpha_count`, `last_fetched` | Induk dari 4 tabel detail |
| `assessments` | `id` (INTEGER autoincrement) | `title`, `status`, `score` (nullable), `position` | `course_id` → `courses.id`, `ON DELETE CASCADE` |
| `attendance_logs` | `id` (INTEGER autoincrement) | `title`, `status`, `position` | `course_id` → `courses.id`, `ON DELETE CASCADE` |
| `feedback_notes` | `id` (INTEGER autoincrement) | `title`, `body`, `position` | `course_id` → `courses.id`, `ON DELETE CASCADE` |
| `class_schedules` | `id` (INTEGER, id server/fallback) | `course_name` (denormalisasi), `room`, `day_of_week` (1–7), `start_minutes`, `end_minutes` | `course_id` → `courses.id`, `ON DELETE CASCADE` |

**Kardinalitas**

| Relasi | Kardinalitas | Arti |
|---|---|---|
| `courses` → `assessments` | 1 : N | Satu course punya banyak assessment/tugas |
| `courses` → `attendance_logs` | 1 : N | Satu course punya banyak catatan kehadiran |
| `courses` → `feedback_notes` | 1 : N | Satu course punya banyak catatan feedback |
| `courses` → `class_schedules` | 1 : N | Satu course bisa punya beberapa sesi/jadwal mingguan |

Catatan:

- Semua foreign key memakai `ON DELETE CASCADE`, dan `PRAGMA foreign_keys = ON` dijalankan di `beforeOpen`.
- `assessments`, `attendance_logs`, `feedback_notes`, dan `class_schedules` memakai `id` autoincrement lokal, bukan id server, karena payload backend tidak selalu mengirim id detail.
- `position` menyimpan urutan dari server agar tampilan konsisten.
- `last_fetched` (UTC millis) hanya ada di `students` dan `courses`; nilai tertua dipakai untuk menentukan cache basi (TTL 15 menit).

### 20.2 ERD Backend — Inti Akademik (MySQL/Sequelize)

![ERD backend — inti akademik](erd/erd_backend_academic.png)

**Tabel**

| Tabel | Primary key | Kolom penting | Relasi |
|---|---|---|---|
| `users` | `id` (BIGINT UNSIGNED) | `email` (unik), `password_hash`, `role` (`student`/`lecturer`) | 1 : 0..1 ke `students` dan `lecturers` |
| `students` | `id` | `user_id` (unik, FK), `student_id` (unik, NIM), `full_name` | N : 1 `users`; 1 : N `enrollments` |
| `lecturers` | `id` | `user_id` (unik, FK), `lecturer_id` (unik), `full_name` | N : 1 `users`; 1 : N `classes`; 1 : N `grading_configurations` (sebagai `created_by`) |
| `courses` | `id` | `course_code` (unik), `course_name`, `credits` | 1 : N `classes` |
| `academic_periods` | `id` | `academic_year`, `semester` (`odd`/`even`/`short`), `start_date`, `end_date` | 1 : N `classes`; unik (`academic_year`, `semester`) |
| `classes` | `id` | `course_id` (FK), `lecturer_id` (FK), `academic_period_id` (FK), `class_code`, `join_code` (unik) | N : 1 `courses`/`lecturers`/`academic_periods`; 1 : N `enrollments`, `assessments`, `attendance_sessions`, `grading_configurations`; unik (`course_id`, `academic_period_id`, `class_code`) |
| `enrollments` | `id` | `student_id` (FK), `class_id` (FK), `status` (`active`/`dropped`/`completed`), `enrolled_at` | N : 1 `students`/`classes`; 1 : N `assessment_scores`, `attendance_records`, `submissions`, `course_results`; unik (`student_id`, `class_id`) |

**Kardinalitas ringkas**

```
users 1 ──── 0..1 students
users 1 ──── 0..1 lecturers
courses 1 ──── N classes
academic_periods 1 ──── N classes
lecturers 1 ──── N classes
students 1 ──── N enrollments
classes 1 ──── N enrollments
```

### 20.3 ERD Backend — Penilaian, Submission, Kehadiran, Grading

Dua diagram dipisah agar tetap terbaca: yang pertama berfokus pada assessment → assignment → submission → score, yang kedua pada attendance → grading → course result.

![ERD backend — assessment, submission, dan score](erd/erd_backend_assessment.png)

![ERD backend — attendance, grading, dan course result](erd/erd_backend_attendance.png)

**Tabel**

| Tabel | Primary key | Kolom penting | Relasi |
|---|---|---|---|
| `assessments` | `id` | `class_id` (FK), `title`, `description`, `type` (`assignment`/`exam`/`quiz`/`other`), `max_score`, `due_at` | N : 1 `classes`; 1 : N `assessment_scores`; 1 : 0..1 `assignments`; 1 : N `grading_components` |
| `assignments` | `id` | `assessment_id` (FK, unik) | 1 : 0..1 `assessments`; 1 : N `submissions` |
| `submissions` | `id` | `assignment_id` (FK), `enrollment_id` (FK), `submitted_at` | N : 1 `assignments`/`enrollments`; 1 : N `submission_files`; unik (`assignment_id`, `enrollment_id`) |
| `submission_files` | `id` | `submission_id` (FK), metadata file | N : 1 `submissions` |
| `assessment_scores` | `id` | `assessment_id` (FK), `enrollment_id` (FK), `score`, `feedback`, `graded_at` | N : 1 `assessments`/`enrollments` |
| `attendance_sessions` | `id` | `class_id` (FK), `session_date` | N : 1 `classes`; 1 : N `attendance_records`; unik (`class_id`, `session_date`) |
| `attendance_records` | `id` | `attendance_session_id` (FK), `enrollment_id` (FK), `status` (`present`/`late`/`absent`/`excused`), `recorded_at` | N : 1 `attendance_sessions`/`enrollments`; unik (`attendance_session_id`, `enrollment_id`) |
| `grading_configurations` | `id` | `class_id` (FK), `version`, `created_by` (FK lecturer), `created_at` | N : 1 `classes`; N : 1 `lecturers`; 1 : N `grading_components`, `course_results`; unik (`class_id`, `version`) |
| `grading_components` | `id` | `grading_configuration_id` (FK), `name`, `component_type` (`assessment`/`assignment_average`/`attendance`), `weight`, `assessment_id` (FK opsional) | N : 1 `grading_configurations`; N : 1 `assessments` (opsional) |
| `course_results` | `id` | `enrollment_id` (FK), `grading_configuration_id` (FK), `final_score`, `grade_point`, `calculated_at` | N : 1 `enrollments`/`grading_configurations`; unik (`enrollment_id`, `grading_configuration_id`) |

**Kardinalitas ringkas**

```
classes 1 ──── N assessments
assessments 1 ──── N assessment_scores
assessments 1 ──── 0..1 assignments
assignments 1 ──── N submissions
submissions 1 ──── N submission_files
classes 1 ──── N attendance_sessions
attendance_sessions 1 ──── N attendance_records
enrollments 1 ──── N assessment_scores / attendance_records / submissions / course_results
grading_configurations 1 ──── N grading_components
grading_configurations 1 ──── N course_results
```

### 20.4 Pemetaan tabel backend → cache lokal

| Data di UI | Tabel lokal | Sumber backend | Catatan transformasi |
|---|---|---|---|
| Profil mahasiswa | `students` | `GET /student/me` (agregasi `students`, `users`, `enrollments`, `classes`, `courses`, `course_results`) | `student_id` → `nim`; `full_name` → `name`; SKS/IP dihitung backend |
| Daftar course | `courses` | `GET /student/courses` (join `enrollments`+`classes`+`courses`+`course_results`) | `course_id` → `id`; `course_name` → `name`; `course_code` → `code`; `colorIndex = (id-1) % 6` |
| Assessment/tugas | `assessments` | `assessments` + `assessment_scores` + `submissions` | Skor dinormalisasi ke persen 0–100; status `onTime`/`late`/`missing` |
| Kehadiran | `attendance_logs` | `attendance_records` + `attendance_sessions` | `present`/`late` → `attend`; `excused`/`permit` → `permit`; `absent` → `alpha`; `sick` → `sick` |
| Feedback | `feedback_notes` | `assessment_scores.feedback` | Dijadikan catatan “Feedback <judul assessment>” dengan `body` = feedback |
| Jadwal kelas | `class_schedules` | **belum ada** di backend (kontrak `schedule: []`) | Mock API mengisi contoh; backend asli belum punya tabel timetable/room |
| Nilai akhir | `courses.grade`/`letter` | `course_results.final_score`/`grade_point` | `grade = round(final_score)`; `letter` dipetakan backend |

**Implikasi desain:**

- UI tidak pernah join tabel; semua agregasi dilakukan backend atau saat `saveSnapshot()`.
- `class_schedules` sengaja mendenormalisasi `course_name` dan `room` agar penjadwalan notifikasi tidak perlu join.
- Perubahan schema lokal harus menaikkan `schemaVersion` (saat ini 2) dan menambah langkah migrasi di `onUpgrade`.

---

> **Catatan akhir:** dokumen ini dibuat dari pembacaan source code `frontend/lib`, `frontend/pubspec.yaml`, `frontend/android`, `frontend/test`, `backend/src/models`, `backend/src/server.js`, serta `backend/README.md` pada commit `70f00e8`, lalu diverifikasi ulang pada 5 Desember 2026 (`flutter analyze` dan `flutter test`). Screenshot dihasilkan dari aplikasi yang berjalan dengan `MockNexaApi` (`NEXA_USE_MOCK=true`) pada perangkat Android. Jika ada perubahan kode setelah tanggal tersebut, bagian terkait perlu diperbarui.
