"""Render the NEXA ERD diagrams used by NEXA-Mobile-Detail.{md,docx}.

Run from the repository root:
    python frontend/docs/tools/erd_gen.py
Outputs PNG files into frontend/docs/erd/.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "frontend" / "docs" / "erd"
FONT_DIR = ROOT / "frontend" / "asset" / "fonts"

NAVY = (0, 36, 93)
NAVY_SOFT = (37, 72, 130)
HEADER = (0, 36, 93)
BODY_A = (255, 255, 255)
BODY_B = (244, 247, 252)
BORDER = (190, 201, 216)
LINE = (90, 112, 146)
TEXT = (27, 37, 52)
MUTED = (110, 122, 140)
GOLD = (196, 138, 22)
WHITE = (255, 255, 255)
BG = (255, 255, 255)


def font(size, bold=False):
    name = "Poppins-Bold.ttf" if bold else "Poppins-Regular.ttf"
    return ImageFont.truetype(str(FONT_DIR / name), size)


class Table:
    def __init__(self, name, columns, x, y, width=240, row_h=22, header_h=40):
        self.name = name
        self.columns = columns  # list of (name, key) where key is "", "PK", "FK"
        self.x = x
        self.y = y
        self.w = width
        self.row_h = row_h
        self.header_h = header_h
        self.h = header_h + row_h * len(columns) + 10

    @property
    def left(self):
        return self.x

    @property
    def right(self):
        return self.x + self.w

    @property
    def top(self):
        return self.y

    @property
    def bottom(self):
        return self.y + self.h

    @property
    def cx(self):
        return self.x + self.w / 2

    @property
    def cy(self):
        return self.y + self.h / 2

    def anchor(self, side, offset=0.5):
        if side == "left":
            return (self.left, self.y + self.h * offset)
        if side == "right":
            return (self.right, self.y + self.h * offset)
        if side == "top":
            return (self.x + self.w * offset, self.top)
        return (self.x + self.w * offset, self.bottom)


def rounded(draw, box, radius, fill, outline, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_table(draw, t, title_size=18, row_size=15):
    # shadow
    rounded(
        draw,
        (t.x + 4, t.y + 5, t.right + 4, t.bottom + 5),
        10,
        (232, 236, 242),
        (232, 236, 242),
    )
    rounded(draw, (t.x, t.y, t.right, t.bottom), 10, BODY_A, BORDER, 2)
    # header
    draw.rounded_rectangle(
        (t.x, t.y, t.right, t.y + t.header_h),
        radius=10,
        fill=HEADER,
    )
    draw.rectangle(
        (t.x, t.y + t.header_h - 12, t.right, t.y + t.header_h),
        fill=HEADER,
    )
    draw.text(
        (t.x + 12, t.y + 8),
        t.name,
        font=font(title_size, True),
        fill=WHITE,
    )
    # rows
    y = t.y + t.header_h
    for i, (col, key) in enumerate(t.columns):
        fill = BODY_A if i % 2 == 0 else BODY_B
        draw.rectangle((t.x + 1, y, t.right - 1, y + t.row_h), fill=fill)
        draw.line((t.x + 1, y, t.right - 1, y), fill=(228, 233, 240), width=1)
        label = col
        draw.text((t.x + 12, y + 2), label, font=font(row_size), fill=TEXT)
        if key:
            badge = "PK" if key == "PK" else "FK"
            color = GOLD if key == "PK" else NAVY_SOFT
            bw = 30 if badge == "PK" else 28
            bx = t.right - bw - 8
            draw.rounded_rectangle(
                (bx, y + 2, bx + bw, y + t.row_h - 3),
                radius=4,
                fill=(255, 246, 222) if key == "PK" else (226, 236, 250),
                outline=None,
            )
            tw = draw.textlength(badge, font=font(row_size - 2, True))
            draw.text(
                (bx + (bw - tw) / 2, y + 2),
                badge,
                font=font(row_size - 2, True),
                fill=color,
            )
        y += t.row_h
    draw.line((t.x, y + 5, t.right, y + 5), fill=BORDER, width=1)


def draw_polyline(draw, points, color=LINE, width=2):
    draw.line(points, fill=color, width=width, joint="curve")


def draw_one(draw, point, direction, color=LINE):
    x, y = point
    if direction in ("left", "right"):
        draw.line((x, y - 9, x, y + 9), fill=color, width=3)
    else:
        draw.line((x - 9, y, x + 9, y), fill=color, width=3)


def draw_many(draw, point, direction, color=LINE):
    x, y = point
    if direction == "left":
        draw.line((x, y, x + 12, y - 7), fill=color, width=2)
        draw.line((x, y, x + 12, y), fill=color, width=2)
        draw.line((x, y, x + 12, y + 7), fill=color, width=2)
    elif direction == "right":
        draw.line((x, y, x - 12, y - 7), fill=color, width=2)
        draw.line((x, y, x - 12, y), fill=color, width=2)
        draw.line((x, y, x - 12, y + 7), fill=color, width=2)
    elif direction == "top":
        draw.line((x, y, x - 7, y + 12), fill=color, width=2)
        draw.line((x, y, x, y + 12), fill=color, width=2)
        draw.line((x, y, x + 7, y + 12), fill=color, width=2)
    else:
        draw.line((x, y, x - 7, y - 12), fill=color, width=2)
        draw.line((x, y, x, y - 12), fill=color, width=2)
        draw.line((x, y, x + 7, y - 12), fill=color, width=2)


def label(draw, x, y, text, size=14, color=MUTED):
    draw.text((x, y), text, font=font(size, True), fill=color)


def connect(draw, points, src_dir, dst_dir, src_label="1", dst_label="N"):
    draw_polyline(draw, points)
    draw_one(draw, points[0], src_dir)
    draw_many(draw, points[-1], dst_dir)
    if src_label:
        x, y = points[0]
        label(draw, x + 8, y - 24, src_label)
    if dst_label:
        x, y = points[-1]
        label(draw, x - 26 if dst_dir in ("left", "right") else x + 10, y - 26, dst_label)


def new_canvas(w, h, title, subtitle):
    img = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(img)
    draw.text((40, 30), title, font=font(30, True), fill=NAVY)
    draw.text((40, 76), subtitle, font=font(15), fill=MUTED)
    draw.line((40, 108, w - 40, 108), fill=(210, 219, 232), width=2)
    return img, draw


def local_erd():
    img, draw = new_canvas(
        1240,
        940,
        "ERD — Database Lokal NEXA (Drift/SQLite)",
        "Cache offline-first: 1 profil mahasiswa + course + 4 tabel detail. Semua FK memakai ON DELETE CASCADE.",
    )

    students = Table(
        "students",
        [
            ("nim", "PK"),
            ("name", ""),
            ("sks_semester", ""),
            ("sks_total", ""),
            ("ip_semester", ""),
            ("ip_cumulative", ""),
            ("last_fetched", ""),
        ],
        40,
        170,
        width=230,
    )
    courses = Table(
        "courses",
        [
            ("id", "PK"),
            ("name", ""),
            ("code", ""),
            ("color_index", ""),
            ("grade", ""),
            ("letter", ""),
            ("task_score", ""),
            ("attend_score", ""),
            ("uts_score", ""),
            ("uas_score", ""),
            ("attend_percent", ""),
            ("attend_count", ""),
            ("permit_count", ""),
            ("sick_count", ""),
            ("alpha_count", ""),
            ("last_fetched", ""),
        ],
        420,
        250,
        width=250,
    )
    assessments = Table(
        "assessments",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("title", ""),
            ("status", ""),
            ("score", ""),
            ("position", ""),
        ],
        910,
        130,
        width=270,
    )
    schedules = Table(
        "class_schedules",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("course_name", ""),
            ("room", ""),
            ("day_of_week", ""),
            ("start_minutes", ""),
            ("end_minutes", ""),
        ],
        910,
        330,
        width=270,
    )
    attendance = Table(
        "attendance_logs",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("title", ""),
            ("status", ""),
            ("position", ""),
        ],
        910,
        545,
        width=270,
    )
    feedback = Table(
        "feedback_notes",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("title", ""),
            ("body", ""),
            ("position", ""),
        ],
        910,
        720,
        width=270,
    )

    for t in (students, courses, assessments, schedules, attendance, feedback):
        draw_table(draw, t)

    # courses -> detail tables
    connect(
        draw,
        [(courses.right, 300), (805, 300), (805, assessments.cy), (assessments.left, assessments.cy)],
        "right",
        "left",
    )
    connect(
        draw,
        [(courses.right, 430), (805, 430), (805, schedules.cy), (schedules.left, schedules.cy)],
        "right",
        "left",
    )
    connect(
        draw,
        [(courses.right, 560), (805, 560), (805, attendance.cy), (attendance.left, attendance.cy)],
        "right",
        "left",
    )
    connect(
        draw,
        [(courses.right, 620), (805, 620), (805, feedback.cy), (feedback.left, feedback.cy)],
        "right",
        "left",
    )

    label(draw, 45, 405, "Tidak ada FK ke tabel lain:", 13)
    label(draw, 45, 425, "hanya 1 baris profil aktif.", 13)
    label(draw, 45, 860, "Legenda:  PK = primary key   FK = foreign key   1 = one   N = many", 13)

    img.save(OUT / "erd_local.png")
    print("wrote", OUT / "erd_local.png")


def academic_erd():
    img, draw = new_canvas(
        1300,
        1160,
        "ERD Backend — Inti Akademik (MySQL/Sequelize)",
        "users → students/lecturers → classes → enrollments. Kampus sebagai sumber kebenaran data.",
    )

    users = Table(
        "users",
        [("id", "PK"), ("email", ""), ("password_hash", ""), ("role", "")],
        520,
        150,
        width=260,
    )
    students = Table(
        "students",
        [("id", "PK"), ("user_id", "FK"), ("student_id", ""), ("full_name", "")],
        40,
        440,
        width=250,
    )
    lecturers = Table(
        "lecturers",
        [("id", "PK"), ("user_id", "FK"), ("lecturer_id", ""), ("full_name", "")],
        1010,
        440,
        width=250,
    )
    classes = Table(
        "classes",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("lecturer_id", "FK"),
            ("academic_period_id", "FK"),
            ("class_code", ""),
            ("join_code", ""),
        ],
        520,
        660,
        width=260,
    )
    courses = Table(
        "courses",
        [("id", "PK"), ("course_code", ""), ("course_name", ""), ("credits", "")],
        40,
        720,
        width=250,
    )
    periods = Table(
        "academic_periods",
        [
            ("id", "PK"),
            ("academic_year", ""),
            ("semester", ""),
            ("start_date", ""),
            ("end_date", ""),
        ],
        1000,
        700,
        width=250,
    )
    enrollments = Table(
        "enrollments",
        [
            ("id", "PK"),
            ("student_id", "FK"),
            ("class_id", "FK"),
            ("status", ""),
            ("enrolled_at", ""),
        ],
        520,
        920,
        width=260,
    )

    for t in (users, students, lecturers, classes, courses, periods, enrollments):
        draw_table(draw, t)

    connect(draw, [(620, users.bottom), (620, 350), (students.cx, 350), (students.cx, students.top)], "bottom", "top")
    connect(draw, [(680, users.bottom), (680, 350), (lecturers.cx, 350), (lecturers.cx, lecturers.top)], "bottom", "top")
    connect(draw, [(students.right, 520), (340, 520), (340, enrollments.cy), (enrollments.left, enrollments.cy)], "right", "left")
    connect(draw, [(courses.right, 760), (classes.left, 760)], "right", "left")
    connect(draw, [(periods.left, 760), (classes.right, 760)], "left", "right")
    connect(draw, [(lecturers.cx, lecturers.bottom), (lecturers.cx, 600), (classes.cx + 40, 600), (classes.cx + 40, classes.top)], "bottom", "top")
    connect(draw, [(classes.cx - 40, classes.bottom), (classes.cx - 40, enrollments.top)], "bottom", "top")

    label(draw, 45, 1110, "Legenda:  PK = primary key   FK = foreign key   1 = one   N = many", 13)
    img.save(OUT / "erd_backend_academic.png")
    print("wrote", OUT / "erd_backend_academic.png")


def assessment_erd():
    img, draw = new_canvas(
        1400,
        1120,
        "ERD Backend — Assessment, Submission & Score",
        "classes dan enrollments sebagai penghubung; assessment memiliki assignment, submission, dan score.",
    )

    classes = Table(
        "classes",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("lecturer_id", "FK"),
            ("academic_period_id", "FK"),
            ("class_code", ""),
            ("join_code", ""),
        ],
        40,
        600,
        width=240,
    )
    enrollments = Table(
        "enrollments",
        [
            ("id", "PK"),
            ("student_id", "FK"),
            ("class_id", "FK"),
            ("status", ""),
            ("enrolled_at", ""),
        ],
        40,
        880,
        width=240,
    )
    assessments = Table(
        "assessments",
        [
            ("id", "PK"),
            ("class_id", "FK"),
            ("title", ""),
            ("type", ""),
            ("max_score", ""),
            ("due_at", ""),
        ],
        420,
        110,
        width=250,
    )
    assignments = Table(
        "assignments",
        [("id", "PK"), ("assessment_id", "FK")],
        800,
        110,
        width=240,
    )
    submissions = Table(
        "submissions",
        [
            ("id", "PK"),
            ("assignment_id", "FK"),
            ("enrollment_id", "FK"),
            ("submitted_at", ""),
        ],
        800,
        350,
        width=240,
    )
    files = Table(
        "submission_files",
        [("id", "PK"), ("submission_id", "FK"), ("file_path", "")],
        1120,
        350,
        width=240,
    )
    scores = Table(
        "assessment_scores",
        [
            ("id", "PK"),
            ("assessment_id", "FK"),
            ("enrollment_id", "FK"),
            ("score", ""),
            ("feedback", ""),
            ("graded_at", ""),
        ],
        800,
        680,
        width=250,
    )

    for t in (classes, enrollments, assessments, assignments, submissions, files, scores):
        draw_table(draw, t)

    connect(draw, [(classes.cx - 40, classes.top), (classes.cx - 40, 360), (assessments.cx, 360), (assessments.cx, assessments.bottom)], "top", "bottom")
    connect(draw, [(classes.cx, classes.bottom), (classes.cx, enrollments.top)], "bottom", "top")
    connect(draw, [(enrollments.right, 960), (720, 960), (720, 780), (scores.left, 780)], "right", "left")
    connect(draw, [(assessments.right, 200), (assignments.left, 200)], "right", "left")
    connect(draw, [(assignments.cx, assignments.bottom), (assignments.cx, submissions.top)], "bottom", "top")
    connect(draw, [(submissions.right, 400), (files.left, 400)], "right", "left")
    connect(draw, [(assessments.right, 280), (740, 280), (740, 720), (scores.left, 720)], "right", "left")

    label(draw, 45, 1070, "Legenda:  PK = primary key   FK = foreign key   1 = one   N = many", 13)
    img.save(OUT / "erd_backend_assessment.png")
    print("wrote", OUT / "erd_backend_assessment.png")


def attendance_erd():
    img, draw = new_canvas(
        1400,
        1080,
        "ERD Backend — Attendance, Grading & Course Result",
        "Kehadiran per sesi dan konfigurasi bobot nilai menghasilkan course_results per enrollment.",
    )

    classes = Table(
        "classes",
        [
            ("id", "PK"),
            ("course_id", "FK"),
            ("lecturer_id", "FK"),
            ("academic_period_id", "FK"),
            ("class_code", ""),
            ("join_code", ""),
        ],
        40,
        420,
        width=240,
    )
    enrollments = Table(
        "enrollments",
        [
            ("id", "PK"),
            ("student_id", "FK"),
            ("class_id", "FK"),
            ("status", ""),
            ("enrolled_at", ""),
        ],
        40,
        760,
        width=240,
    )
    sessions = Table(
        "attendance_sessions",
        [("id", "PK"), ("class_id", "FK"), ("session_date", "")],
        380,
        110,
        width=260,
    )
    records = Table(
        "attendance_records",
        [
            ("id", "PK"),
            ("attendance_session_id", "FK"),
            ("enrollment_id", "FK"),
            ("status", ""),
            ("recorded_at", ""),
        ],
        760,
        110,
        width=270,
    )
    grading = Table(
        "grading_configurations",
        [
            ("id", "PK"),
            ("class_id", "FK"),
            ("version", ""),
            ("created_by", "FK"),
            ("created_at", ""),
        ],
        380,
        450,
        width=260,
    )
    components = Table(
        "grading_components",
        [
            ("id", "PK"),
            ("grading_configuration_id", "FK"),
            ("name", ""),
            ("component_type", ""),
            ("weight", ""),
            ("assessment_id", "FK"),
        ],
        760,
        450,
        width=270,
    )
    results = Table(
        "course_results",
        [
            ("id", "PK"),
            ("enrollment_id", "FK"),
            ("grading_configuration_id", "FK"),
            ("final_score", ""),
            ("grade_point", ""),
        ],
        1080,
        450,
        width=260,
    )

    for t in (classes, enrollments, sessions, records, grading, components, results):
        draw_table(draw, t)

    connect(draw, [(classes.cx - 40, classes.top), (classes.cx - 40, 160), (sessions.left, 160)], "top", "left")
    connect(draw, [(sessions.right, 160), (records.left, 160)], "right", "left")
    connect(draw, [(classes.cx, classes.bottom), (classes.cx, grading.top)], "bottom", "top")
    connect(draw, [(grading.right, 500), (components.left, 500)], "right", "left")
    connect(draw, [(grading.right, 470), (700, 470), (700, 400), (1150, 400), (1150, results.top)], "right", "top")
    connect(draw, [(enrollments.right, 830), (350, 830), (350, 300), (records.cx, 300), (records.cx, records.bottom)], "right", "bottom")
    connect(draw, [(enrollments.right, 900), (720, 900), (720, 700), (results.cx, 700), (results.cx, results.bottom)], "right", "bottom")

    label(draw, 45, 1030, "Legenda:  PK = primary key   FK = foreign key   1 = one   N = many", 13)
    img.save(OUT / "erd_backend_attendance.png")
    print("wrote", OUT / "erd_backend_attendance.png")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    local_erd()
    academic_erd()
    assessment_erd()
    attendance_erd()
