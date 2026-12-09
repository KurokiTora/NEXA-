export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL as string | undefined
)?.replace(/\/+$/, '') ||
  "http://localhost:3000";

const TOKEN_KEY = "nexa.desktop.token";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    if (response.status === 401) {
      setToken(null);
    }
    const message =
      body && typeof body === "object" && "error" in body
        ? String((body as { error: unknown }).error)
        : `Request gagal (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return body as T;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
}

export interface Lecturer {
  id: number;
  lecturerId: string;
  name: string;
  email: string;
}

export interface ClassSummary {
  id: number;
  code: string;
  courseCode: string;
  name: string;
  credits: number;
  students: number;
}

export interface Dashboard {
  lecturer: Lecturer;
  stats: {
    classCount: number;
    studentCount: number;
    averageGrade: number;
    attendancePercent: number;
  };
  classes: ClassSummary[];
}

export type AttendanceStatus = "present" | "late" | "excused" | "absent";

export interface ClassStudent {
  id: number;
  nim: string;
  name: string;
  enrollmentId: number;
  finalScore: number | null;
  gradePoint: number | null;
  letter: string | null;
  attendancePercent: number | null;
  presentCount: number;
  recordedCount: number;
  totalSessions: number;
  latestAttendanceStatus: AttendanceStatus | null;
}

export interface ClassDetail {
  class: Omit<ClassSummary, "students">;
  students: ClassStudent[];
}

export interface Assessment {
  assessmentId: number;
  assessmentScoreId: number | null;
  title: string;
  type: string;
  maxScore: number;
  score: number | null;
  feedback: string | null;
  submittedAt: string | null;
  dueAt: string | null;
}

export interface AttendanceItem {
  sessionId: number;
  recordId: number | null;
  sessionDate: string;
  title: string;
  status: AttendanceStatus | null;
  recordedAt: string | null;
}

export interface AttendanceSummary {
  totalSessions: number;
  recordedSessions: number;
  presentCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  attendancePercent: number | null;
}

export interface GradingWeights {
  tugas: number;
  uts: number;
  uas: number;
  kehadiran: number;
}

export interface GradingBreakdown {
  weights: GradingWeights;
  totalWeight: number;
  components: {
    tugasAvg: number;
    tugasTotalScore: number;
    tugasCount: number;
    utsScore: number;
    uasScore: number;
    attendancePercent: number;
    attendedCount: number;
    totalSessions: number;
    tugasContribution: number;
    utsContribution: number;
    uasContribution: number;
    kehadiranContribution: number;
  };
  finalScore: number;
  gradePoint: number;
  letter: string;
}

export interface StudentDetail {
  class: Omit<ClassSummary, "students">;
  student: {
    id: number;
    nim: string;
    name: string;
    enrollmentId: number;
  };
  courseResult: {
    id: number;
    finalScore: number;
    gradePoint: number;
    letter: string;
  } | null;
  grading: GradingBreakdown;
  assessments: Assessment[];
  attendance: AttendanceItem[];
  attendanceSummary: AttendanceSummary;
}

export interface FeedbackItem {
  id: number;
  feedback: string;
  score: number | null;
  maxScore: number;
  assessmentId: number;
  assessmentTitle: string;
  courseName: string;
  courseCode: string;
  classId: number;
  studentId: number;
  nim: string;
  studentName: string;
  enrollmentId: number;
  updatedAt: string | null;
}

export const api = {
  login(email: string, password: string) {
    return request<Session>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  dashboard() {
    return request<Dashboard>("/lecturer/dashboard");
  },

  classes() {
    return request<ClassSummary[]>("/lecturer/classes");
  },

  classDetail(classId: string | number) {
    return request<ClassDetail>(`/lecturer/classes/${classId}`);
  },

  studentDetail(classId: string | number, studentId: string | number) {
    return request<StudentDetail>(
      `/lecturer/classes/${classId}/students/${studentId}`
    );
  },

  feedback() {
    return request<FeedbackItem[]>("/lecturer/feedback");
  },

  updateStudentName(studentId: number, name: string) {
    return request<{ id: number; name: string }>(
      `/lecturer/api/students/${studentId}`,
      { method: "PATCH", body: JSON.stringify({ name }) }
    );
  },

  updateCourseResult(resultId: number, finalScore: number) {
    return request<{
      id: number;
      finalScore: number;
      gradePoint: number;
      letter: string;
    }>(`/lecturer/api/course-results/${resultId}`, {
      method: "PATCH",
      body: JSON.stringify({ finalScore }),
    });
  },

  updateGradingWeights(
    classId: number,
    payload: GradingWeights & { notifyMobile?: boolean }
  ) {
    return request<{
      classId: number;
      weights: GradingWeights;
      updatedCount: number;
    }>(`/lecturer/api/classes/${classId}/grading-weights`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  sendNotification(
    classId: number,
    payload: { enrollmentId?: number; title: string; body: string }
  ) {
    return request<{
      classId: number;
      sentCount: number;
      title: string;
      body: string;
    }>(`/lecturer/api/classes/${classId}/notifications`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAssessment(
    assessmentId: number,
    enrollmentId: number,
    payload: { score?: number; feedback?: string; notifyMobile?: boolean }
  ) {
    return request<{
      assessmentId: number;
      enrollmentId: number;
      score: number;
      feedback: string | null;
      courseResult?: {
        finalScore: number;
        gradePoint: number;
        letter: string;
      };
    }>(
      `/lecturer/api/assessments/${assessmentId}/enrollments/${enrollmentId}`,
      { method: "PATCH", body: JSON.stringify(payload) }
    );
  },

  updateAttendance(
    sessionId: number,
    enrollmentId: number,
    status: AttendanceStatus,
    notifyMobile = false
  ) {
    return request<{
      sessionId: number;
      enrollmentId: number;
      status: AttendanceStatus;
    }>(
      `/lecturer/api/attendance/${sessionId}/enrollments/${enrollmentId}`,
      { method: "PATCH", body: JSON.stringify({ status, notifyMobile }) }
    );
  },

  createAttendanceSession(
    classId: number,
    payload: {
      sessionDate: string;
      enrollmentId?: number;
      status?: AttendanceStatus;
      notifyMobile?: boolean;
    }
  ) {
    return request<{
      sessionId: number;
      classId: number;
      sessionDate: string;
      enrollmentId: number | null;
      status: AttendanceStatus | null;
    }>(`/lecturer/api/classes/${classId}/attendance-sessions`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  chat(message: string) {
    return request<{ reply: string }>("/chatbot/message", {
      method: "POST",
      body: JSON.stringify({ message }),
    });
  },
};
