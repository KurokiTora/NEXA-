import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../data/models/course.dart';
import '../data/models/performance_summary.dart';
import '../state/sync_state.dart';
import '../style/color_style.dart';
import '../style/text_style.dart';
import '../widgets/course_list_screen.dart';
import '../widgets/states/skeletons.dart';
import 'attend_detail.dart';

class AttendPage extends StatelessWidget {
  const AttendPage({super.key});

  @override
  Widget build(BuildContext context) {
    final courses = context.watch<List<Course>?>();
    final list = courses ?? const <Course>[];
    final summary = PerformanceSummary.fromCourses(list);
    final isSyncing = context.select<SyncState, bool>((s) => s.isRefreshing);
    final showSkeleton = courses == null || (list.isEmpty && isSyncing);

    return CourseListScreen(
      title: 'My Attendance',
      subtitle: 'Track your class attendance and stay consistent',
      courses: list,
      isLoading: courses == null,
      cardLabel: 'Overall Attendance',
      cardValue: summary.hasData ? '${summary.averageAttendance}%' : '-',
      extra: showSkeleton
          ? Row(
              children: [
                for (final color in const [
                  AppColor.Success,
                  AppColor.SubjectBlue,
                  AppColor.Average,
                  AppColor.Fail,
                ])
                  Expanded(child: StatBoxSkeleton(color: color)),
              ],
            )
          : Row(
              children: [
                _countBox(Icons.check_circle, '${summary.totalAttend}', 'Attend', AppColor.Success),
                _countBox(Icons.assignment_outlined, '${summary.totalPermit}', 'Permit', AppColor.SubjectBlue),
                _countBox(Icons.event_busy, '${summary.totalSick}', 'Sick', AppColor.Average),
                _countBox(Icons.cancel, '${summary.totalAlpha}', 'Alpha', AppColor.Fail),
              ],
            ),
      onCourseTap: (course) => Navigator.push(
        context,
        MaterialPageRoute(
          builder: (context) => AttendDetailPage(courseId: course.id),
        ),
      ),
    );
  }

  Widget _countBox(IconData icon, String value, String label, Color color) {
    return Expanded(
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 3),
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Icon(icon, size: 18, color: AppColor.TextBody),
            Text(value, style: AppTextStyles.subheading.copyWith(fontSize: 18)),
            Text(label, style: AppTextStyles.body.copyWith(fontSize: 10)),
          ],
        ),
      ),
    );
  }
}
