import { apiRequest } from "./api";

export class AuthError extends Error {}

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T | null;
}

export function clearSession() {
  localStorage.removeItem("nexa_token");
  localStorage.removeItem("nexa_user");
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const token = localStorage.getItem("nexa_token");

  if (!token) {
    throw new AuthError("Authentication token is required.");
  }

  let result: Envelope<T>;

  try {
    result = await apiRequest<Envelope<T>>(path, {
      method: options.method ?? "GET",
      headers: { Authorization: `Bearer ${token}` },
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if (err instanceof Error && /authentication token/i.test(err.message)) {
      throw new AuthError(err.message);
    }
    throw err;
  }

  if (!result.success || result.data === null) {
    if (/authentication token/i.test(result.message ?? "")) {
      throw new AuthError(result.message);
    }
    throw new Error(result.message || "Request failed.");
  }

  return result.data;
}

export interface MeData {
  id: number;
  email: string;
  role: "lecturer" | "student";
  profile: { lecturerId?: string; studentId?: string; fullName: string } | null;
}

export interface DashboardData {
  stats: {
    attendancePercentage: number | null;
    studentCount: number;
    averageGrade: number | null;
  };
  schedule: {
    id: number;
    day: string;
    classCode: string;
    room: string;
    time: string;
  }[];
}

export interface ClassSummary {
  id: number;
  courseName: string;
  classCode: string;
  studentCount: number;
}

export interface ClassDetail {
  id: number;
  courseName: string;
  classCode: string;
  students: { id: number; fullName: string; studentNumber: string }[];
}

export interface StudentDetail {
  id: number;
  fullName: string;
  studentNumber: string;
  assignments: {
    id: number;
    title: string;
    status: "Completed" | "Not Completed";
    grade: number | null;
  }[];
}

export interface GradeWeights {
  assignments: number;
  attendance: number;
  midterm: number;
  finalExam: number;
}

export interface GradingSettings {
  weights: GradeWeights;
  midtermTitle: string | null;
  finalExamTitle: string | null;
}

export interface GradeScaleItem {
  letter: string;
  minScore: number;
  gradePoint: number;
}

export interface GradingClassInfo {
  id: number;
  classCode: string;
  courseName: string;
  studentCount: number;
  version: number | null;
  synced: boolean;
  examTitles: string[];
}

export interface GradingResultRow {
  classId: number;
  classCode: string;
  studentId: number;
  fullName: string;
  studentNumber: string;
  assignments: number | null;
  attendance: number | null;
  midterm: number | null;
  finalExam: number | null;
  finalScore: number | null;
  letter: string | null;
  gradePoint: number | null;
  complete: boolean;
  missing: string[];
}

export interface GradingData {
  configuration: { savedAt: string } | null;
  settings: GradingSettings;
  defaults: GradeWeights;
  examTitles: string[];
  gradeScale: GradeScaleItem[];
  classes: GradingClassInfo[];
  results: GradingResultRow[];
}

export interface GradingSaveResult {
  classes: {
    classId: number;
    classCode: string;
    version: number;
    newVersion: boolean;
    calculated: number;
    incomplete: number;
  }[];
  newVersions: number;
  calculated: number;
  incomplete: number;
}

export interface FeedbackEntry {
  id: number;
  title: string;
  body: string;
  createdAt: string; // ISO date
}

export interface StudentFeedbackData {
  student: { id: number; fullName: string; studentNumber: string };
  classCode: string;
  courseName: string;
  feedback: FeedbackEntry[];
}

export const getMe = () => request<MeData>("/auth/me");

export const getDashboard = () => request<DashboardData>("/lecturer/dashboard");

export const getClasses = () => request<ClassSummary[]>("/lecturer/classes");

export const getClassDetail = (classId: string | number) =>
  request<ClassDetail>(`/lecturer/classes/${classId}`);

export const getStudentDetail = (
  classId: string | number,
  studentId: string | number
) =>
  request<StudentDetail>(
    `/lecturer/classes/${classId}/students/${studentId}`
  );

export const getGrading = () => request<GradingData>("/lecturer/grading");

export const previewGrading = (settings: GradingSettings) =>
  request<{ results: GradingResultRow[] }>("/lecturer/grading/preview", {
    method: "POST",
    body: settings,
  });

export const saveGrading = (settings: GradingSettings) =>
  request<GradingSaveResult>("/lecturer/grading", {
    method: "PUT",
    body: settings,
  });

export const getStudentFeedback = (
  classId: string | number,
  studentId: string | number
) =>
  request<StudentFeedbackData>(
    `/lecturer/classes/${classId}/students/${studentId}/feedback`
  );

export const addStudentFeedback = (
  classId: string | number,
  studentId: string | number,
  feedback: { title: string; body: string }
) =>
  request<FeedbackEntry>(
    `/lecturer/classes/${classId}/students/${studentId}/feedback`,
    { method: "POST", body: feedback }
  );

export async function requestPasswordReset(email: string): Promise<void> {
  await apiRequest<Envelope<null>>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}