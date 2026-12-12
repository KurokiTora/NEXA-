import { getStudentCourses, getStudentProfile } from './studentmobileservice.js';

const DAYS = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

const ASSESSMENT_STATUS = {
    onTime: 'tepat waktu',
    late: 'terlambat',
    missing: 'belum dikumpulkan'
};

const show = (value, unit = '') =>
    value === null || value === undefined ? 'belum ada data' : `${value}${unit}`;

/**
 * Builds a plain-text summary of the logged-in student's own data (courses,
 * scores, attendance, schedule, lecturer feedback) for the chatbot. It reads
 * the same data the mobile app shows, only for the authenticated student.
 */
export async function buildStudentChatContext(userId) {
    const [profile, courses] = await Promise.all([
        getStudentProfile(userId),
        getStudentCourses(userId)
    ]);

    const lines = [
        `Mahasiswa: ${profile.name} (NIM ${profile.nim})`,
        `SKS semester ini: ${show(profile.sksSemester)}, total SKS: ${show(profile.sksTotal)}`,
        `IP semester: ${show(profile.ipSemester)}, IPK: ${show(profile.ipCumulative)}`,
        `Jumlah mata kuliah: ${courses.length}`
    ];

    for (const course of courses) {
        lines.push('', `Mata kuliah: ${course.name} (${course.code})`);
        lines.push(
            `- Nilai akhir: ${show(course.grade)} (huruf ${course.letter || '-'})`,
            `- Komponen: tugas ${show(course.taskScore)}, kehadiran ${show(course.attendScore)}, UTS ${show(course.utsScore)}, UAS ${show(course.uasScore)}`,
            `- Kehadiran: ${show(course.attendPercent, '%')} (hadir ${course.attendCount}, izin ${course.permitCount}, sakit ${course.sickCount}, alpa ${course.alphaCount})`
        );

        if (course.schedule?.length) {
            const schedule = course.schedule
                .map(
                    item =>
                        `${DAYS[item.dayOfWeek] ?? `hari ${item.dayOfWeek}`} ${item.startTime}-${item.endTime} di ${item.room}`
                )
                .join('; ');
            lines.push(`- Jadwal: ${schedule}`);
        }

        if (course.assessments?.length) {
            const items = course.assessments
                .map(
                    item =>
                        `${item.title}: ${show(item.score)} (${ASSESSMENT_STATUS[item.status] ?? item.status})`
                )
                .join('; ');
            lines.push(`- Tugas dan ujian: ${items}`);
        }

        if (course.feedback?.length) {
            const items = course.feedback
                .slice(0, 3)
                .map(item => `"${item.title}" - ${String(item.body).slice(0, 300)}`)
                .join(' | ');
            lines.push(`- Feedback dosen: ${items}`);
        }
    }

    return lines.join('\n');
}
