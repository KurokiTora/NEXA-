import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../data/models/course.dart';
import '../state/sync_state.dart';
import '../style/color_style.dart';
import '../style/text_style.dart';
import 'course_score_row.dart';
import 'detail_parts.dart';
import 'states/empty_state.dart';
import 'states/refresh_helper.dart';
import 'states/skeletons.dart';

/// Layout shared by the Grade, Attend and Feedback tabs:
/// title, blue summary card, optional extra block, "By Subject" heading and
/// the course list (pull down to sync with the backend).
class CourseListScreen extends StatelessWidget {
  const CourseListScreen({
    super.key,
    required this.title,
    required this.subtitle,
    required this.courses,
    required this.cardLabel,
    required this.cardValue,
    required this.onCourseTap,
    this.cardValueSize = 32,
    this.isLoading = false,
    this.extra,
  });

  final String title;
  final String subtitle;
  final List<Course> courses;
  final String cardLabel;
  final String cardValue;
  final double cardValueSize;

  /// True while the first local-database snapshot has not arrived yet.
  final bool isLoading;
  final Widget? extra;
  final void Function(Course course) onCourseTap;

  @override
  Widget build(BuildContext context) {
    final isSyncing = context.select<SyncState, bool>((s) => s.isRefreshing);
    // Show the skeleton for the very first load and while an empty cache is
    // being filled by a sync, so the empty state never flashes in between.
    final showSkeleton = isLoading || (courses.isEmpty && isSyncing);

    return Scaffold(
      backgroundColor: AppColor.Background,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => refreshWithFeedback(context),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(24, 20, 24, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppTextStyles.heading.copyWith(fontSize: 28)),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: AppTextStyles.body
                      .copyWith(fontSize: 13, color: AppColor.Primary),
                ),
                const SizedBox(height: 16),
                _summaryCard(showSkeleton),
                if (extra != null) ...[const SizedBox(height: 16), extra!],
                const SizedBox(height: 16),
                _bySubjectHeader(),
                const SizedBox(height: 8),
                if (showSkeleton)
                  ...List.generate(3, (_) => const ScoreRowSkeleton())
                else if (courses.isEmpty)
                  const EmptyState(
                    icon: Icons.menu_book_outlined,
                    message: 'No courses yet.\nPull down to refresh.',
                  )
                else
                  ...courses.map(
                    (c) => CourseScoreRow(course: c, onTap: () => onCourseTap(c)),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _summaryCard(bool loading) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
      decoration: BoxDecoration(
        color: AppColor.Secondary,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        children: [
          const CircleAvatar(
            radius: 26,
            backgroundColor: AppColor.Primary,
            child: Icon(Icons.school, color: Colors.white, size: 28),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(cardLabel, style: AppTextStyles.body.copyWith(fontSize: 12)),
                if (loading)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: SkeletonBox(
                      width: 76,
                      height: cardValueSize,
                      radius: 6,
                    ),
                  )
                else
                  Text(
                    cardValue,
                    style:
                        AppTextStyles.heading.copyWith(fontSize: cardValueSize),
                  ),
                Text(
                  'Great Progress! Keep it up!',
                  style: AppTextStyles.body
                      .copyWith(fontSize: 11, color: AppColor.Primary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Section heading "By Subject" followed by a hairline rule to the right.
  /// The course rows below keep their own card style.
  Widget _bySubjectHeader() {
    return Row(
      children: [
        const Icon(
          Icons.layers_outlined,
          color: AppColor.Primary,
          size: 24,
        ),
        const SizedBox(width: 10),
        Text(
          'By Subject',
          style: AppTextStyles.subheading.copyWith(
            color: AppColor.Primary,
            fontSize: 18,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Container(
            height: 1.2,
            color: AppColor.Border.withValues(alpha: 0.8),
          ),
        ),
      ],
    );
  }
}
