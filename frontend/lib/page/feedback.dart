import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../data/models/course.dart';
import '../data/models/performance_summary.dart';
import '../widgets/course_list_screen.dart';
import 'feedback_detail.dart';

class FeedbackPage extends StatelessWidget {
  const FeedbackPage({super.key});

  @override
  Widget build(BuildContext context) {
    final courses = context.watch<List<Course>?>();
    final list = courses ?? const <Course>[];
    final summary = PerformanceSummary.fromCourses(list);

    return CourseListScreen(
      title: 'Feedback',
      subtitle: 'Track your learning progress and achievement',
      courses: list,
      isLoading: courses == null,
      cardLabel: 'Currently on average',
      cardValue: summary.label,
      cardValueSize: 24,
      onCourseTap: (course) => Navigator.push(
        context,
        MaterialPageRoute(
          builder: (context) => FeedbackDetailPage(courseId: course.id),
        ),
      ),
    );
  }
}
