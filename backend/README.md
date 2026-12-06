# NEXA Backend (Express + Sequelize + XAMPP MySQL)

REST API for the Flutter app in `../frontend` and the React desktop app in
`../desktop`.

## 1. Prerequisites

- XAMPP MySQL running on `127.0.0.1:3306`
- Node.js 20+
- Database `lecturer_assistant` already imported in phpMyAdmin
  (the SQL dump is `N:/lecturer_assistant.sql`)

Default XAMPP credentials used by the API:

```
host: 127.0.0.1
port: 3306
database: lecturer_assistant
user: root
password: (empty)
```

Copy `.env.example` to `.env` if you need to change them.

## 2. Install & seed

```bash
cd backend
npm install
npm run seed
```

`npm run seed` is idempotent: if `courses` already has rows it does nothing.
It creates 7 demo courses, classes, enrollments, assessments, scores,
attendance and feedback for the existing demo student.

Demo logins:

```
Mobile (mahasiswa)
NIM: 253100000000
Password: password123

Desktop (dosen)
Email: dosen@nexa.test
Password: password123
```

## 3. Run

```bash
npm start       # normal
npm run dev     # auto-reload with node --watch
```

Test it:

```bash
curl http://localhost:3000/health
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"nim":"253100000000","password":"password123"}'
```

## 4. Endpoints

Endpoints used by Flutter:

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/auth/login` | no |
| POST | `/auth/refresh` | no |
| GET | `/student/me` | Bearer token |
| GET | `/student/courses` | Bearer token |
| POST | `/chatbot/message` | Bearer token |
| GET | `/health` | no |

The response shape matches `frontend/lib/data/remote/http_nexa_api.dart`.

Endpoints used by the desktop app (role `lecturer`/`admin`):

| Method | Path |
| --- | --- |
| GET | `/lecturer/dashboard` |
| GET | `/lecturer/classes` |
| GET | `/lecturer/classes/:id` |
| GET | `/lecturer/classes/:classId/students/:studentId` |
| GET | `/lecturer/feedback` |
| PATCH | `/lecturer/api/students/:id` |
| PATCH | `/lecturer/api/course-results/:id` |
| PATCH | `/lecturer/api/assessments/:assessmentId/enrollments/:enrollmentId` |

All lecturer endpoints require a Bearer token from a lecturer account.

### Realtime

`GET /ws` (WebSocket) sends `{"type":"data-changed","scope":"...","at":...}`
after a lecturer saves a name, grade, score, or feedback. Mobile clients listen
and refresh immediately instead of waiting for the next poll.

### Chatbot (NEXA AI)

`POST /chatbot/message` accepts `{"message": "..."}` and returns
`{"reply": "..."}`. It forwards the message plus the signed-in student's
academic data (courses, grades, attendance, feedback) to Groq.

Add a Groq API key to `backend/.env` (copy from `.env.example`), then restart
the backend:

```
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-20b
```

Without a key the endpoint answers `503` with a clear message; the mobile app
shows that error instead of a dummy reply.

## 5. Connect the Flutter app

The app uses the real API by default (`NEXA_USE_MOCK=false`).

### Phone on Wi-Fi (no USB cable)

The app talks to the backend over the LAN. Nothing has to be tunnelled over
USB, so the phone can be unplugged after installing the APK.

1. Start the backend on the PC: `npm run dev`.
2. Find the PC's Wi-Fi IPv4 with `ipconfig` (look at
   "Wireless LAN adapter WiFi", example `10.200.179.74`).
3. Keep the phone and the PC on the same Wi-Fi/campus network, and let
   Windows Firewall allow `node.exe` on port 3000 for **both** Private and
   Public profiles (the first `node` run normally shows this prompt).
4. Open the app and tap **"Atur alamat server (Wi-Fi)"** under the LOGIN
   button, then enter the PC IP (example `10.200.179.74`). Port `3000` is
   appended automatically; typing `10.200.179.74:3000` works too.

> If the address is saved without `:3000`, the app hits port 80 — on XAMPP
> that is Apache, so `/auth/login` answers 404 and login fails with
> "Server tidak sesuai". The app now adds `:3000` itself and shows that
> dialog when a non-NEXA server answers.

The address is stored in `shared_preferences` (`server_base_url`) and is tried
first on every launch, so it survives restarts and `flutter run` re-installs.
Use **Reset** in that dialog to go back to the built-in defaults
(`127.0.0.1` + `10.0.2.2` on Android).

Check quickly from the phone's side with
`adb shell "nc -w 4 <PC-IP> 3000 </dev/null; echo rc=$?"`; `rc=0` means the
port is reachable.

| Target | Base URL | Command |
| --- | --- | --- |
| Android emulator | `http://10.0.2.2:3000` | `cd frontend && flutter run` |
| Windows / Chrome | `http://localhost:3000` | `cd frontend && flutter run -d windows` |
| Physical phone (Wi-Fi) | PC LAN IP | set it once in the app, or `flutter run --dart-define=NEXA_API_BASE_URL=http://<PC-LAN-IP>:3000` |

To force the old offline sample data instead:

```bash
flutter run --dart-define=NEXA_USE_MOCK=true
```

## Notes / limitations

- The DB schema has no weekly timetable/room table, so `schedule` is returned
  as `[]`; the reminder feature simply has nothing to schedule yet.
- `attendance_records.status` (`present/late/absent/excused`) is mapped to the
  app's `attend/permit/sick/alpha` values.
- The current `lecturer_assistant` database does not contain the `ai_*`
  tables from the SQL dump; they are not required by the mobile API.
