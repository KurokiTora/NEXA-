import type { CardStatusTone } from "../component/card";
import type { AttendanceStatus } from "./api";

export const ATTENDANCE_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
}> = [
  { value: "present", label: "Present" },
  { value: "late", label: "Late" },
  { value: "excused", label: "Excused" },
  { value: "absent", label: "Alpha" },
];

export function attendanceStatusLabel(status: AttendanceStatus | null): string {
  switch (status) {
    case "present":
      return "Present";
    case "late":
      return "Late";
    case "excused":
      return "Excused";
    case "absent":
      return "Alpha";
    default:
      return "Not Recorded";
  }
}

export function attendanceStatusTone(
  status: AttendanceStatus | null
): CardStatusTone {
  switch (status) {
    case "present":
      return "success";
    case "late":
      return "warning";
    case "excused":
      return "info";
    case "absent":
      return "danger";
    default:
      return "neutral";
  }
}

export function formatSessionDate(value: string | null): string {
  if (!value) return "-";
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00`
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
