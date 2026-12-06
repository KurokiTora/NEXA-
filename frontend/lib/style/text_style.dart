import 'package:flutter/material.dart';

/// Poppins is bundled in `asset/fonts/` (see pubspec.yaml), so text renders
/// immediately on the first frame without fetching fonts from the network.
class AppTextStyles {
  static const String fontFamily = 'Poppins';

  static TextStyle heading = const TextStyle(
    fontFamily: fontFamily,
    fontSize: 24,
    fontWeight: FontWeight.bold,
  );

  static TextStyle subheading = const TextStyle(
    fontFamily: fontFamily,
    fontSize: 18,
    fontWeight: FontWeight.w600,
  );

  static TextStyle body = const TextStyle(
    fontFamily: fontFamily,
    fontSize: 16,
    fontWeight: FontWeight.normal,
  );

  static TextStyle report = const TextStyle(
    fontFamily: fontFamily,
    fontSize: 16,
    fontWeight: FontWeight.w400,
  );

  static TextStyle button = const TextStyle(
    fontFamily: fontFamily,
    fontSize: 16,
    fontWeight: FontWeight.w600,
  );
}
