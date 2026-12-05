import 'package:flutter/material.dart';

import '../../style/color_style.dart';
import '../detail_parts.dart';

/// Placeholders that mirror the real widgets while the first local-database
/// snapshot (or the first sync) is still on its way. Every block copies the
/// shape/padding of the content it replaces, so the layout does not jump when
/// the data arrives.

/// One row of the Grade / Feedback / Attend "By Subject" list.
class ScoreRowSkeleton extends StatelessWidget {
  const ScoreRowSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        border: Border.all(color: AppColor.Border, width: 1.5),
        borderRadius: BorderRadius.circular(16),
      ),
      child: const Row(
        children: [
          SkeletonBox(width: 26, height: 26, radius: 6),
          SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SkeletonBox(width: double.infinity, height: 12, radius: 4),
                SizedBox(height: 6),
                SkeletonBox(width: 70, height: 10, radius: 4),
              ],
            ),
          ),
          SizedBox(width: 10),
          SkeletonBox(width: 22, height: 16, radius: 4),
          SizedBox(width: 10),
          SkeletonBox(width: 28, height: 20, radius: 6),
          SizedBox(width: 10),
          SkeletonBox(width: 14, height: 14, radius: 4),
        ],
      ),
    );
  }
}

/// One row of the Dashboard course list (thumbnail + 3 quick actions).
class ActionRowSkeleton extends StatelessWidget {
  const ActionRowSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        border: Border.all(color: AppColor.Border, width: 1.5),
        borderRadius: BorderRadius.circular(16),
      ),
      child: const Row(
        children: [
          SkeletonBox(width: 30, height: 30, radius: 8),
          SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SkeletonBox(width: double.infinity, height: 11, radius: 4),
                SizedBox(height: 6),
                SkeletonBox(width: 60, height: 9, radius: 4),
              ],
            ),
          ),
          SizedBox(width: 6),
          SkeletonBox(width: 18, height: 18, radius: 5),
          SizedBox(width: 12),
          SkeletonBox(width: 18, height: 18, radius: 5),
          SizedBox(width: 12),
          SkeletonBox(width: 18, height: 18, radius: 5),
        ],
      ),
    );
  }
}

/// One of the four academic cards on the Dashboard (SKS / IP).
class AcademicCardSkeleton extends StatelessWidget {
  const AcademicCardSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppColor.Success.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(14),
      ),
      child: const Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SkeletonBox(width: 20, height: 20, radius: 6),
              SizedBox(width: 6),
              SkeletonBox(width: 48, height: 16, radius: 4),
            ],
          ),
          SizedBox(height: 8),
          SkeletonBox(width: 58, height: 9, radius: 4),
          SizedBox(height: 5),
          SkeletonBox(width: 78, height: 11, radius: 4),
        ],
      ),
    );
  }
}

/// One of the four tinted boxes above the Attend list.
class StatBoxSkeleton extends StatelessWidget {
  const StatBoxSkeleton({super.key, required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 3),
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Column(
        children: [
          SkeletonBox(width: 18, height: 18, radius: 5),
          SizedBox(height: 6),
          SkeletonBox(width: 22, height: 16, radius: 4),
          SizedBox(height: 5),
          SkeletonBox(width: 34, height: 8, radius: 4),
        ],
      ),
    );
  }
}

/// One lecturer-feedback card on the Feedback detail page.
class FeedbackNoteSkeleton extends StatelessWidget {
  const FeedbackNoteSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColor.Secondary.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(14),
      ),
      child: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              SkeletonBox(width: 18, height: 18, radius: 5),
              SizedBox(width: 8),
              SkeletonBox(width: 130, height: 13, radius: 4),
            ],
          ),
          SizedBox(height: 12),
          SkeletonBox(width: double.infinity, height: 11, radius: 4),
          SizedBox(height: 7),
          SkeletonBox(width: double.infinity, height: 11, radius: 4),
          SizedBox(height: 7),
          SkeletonBox(width: 150, height: 11, radius: 4),
        ],
      ),
    );
  }
}
