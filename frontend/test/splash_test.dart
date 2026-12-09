import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/page/splash.dart';

void main() {
  testWidgets('splash hands over after the short brand animation', (
    tester,
  ) async {
    var finished = false;

    await tester.pumpWidget(
      MaterialApp(home: SplashPage(onFinished: () => finished = true)),
    );

    // The brand animation is intentionally short and must not wait for any
    // slower startup work.
    expect(finished, isFalse);

    await tester.pump(const Duration(milliseconds: 250));
    expect(finished, isFalse);

    // Finish the brand animation (300 ms), then the 60 ms fade-out.
    await tester.pump(const Duration(milliseconds: 70));
    await tester.pump(const Duration(milliseconds: 80));
    await tester.pump();

    expect(finished, isTrue);
  });

  testWidgets('splash shows its ending progress until bootstrap is ready', (
    tester,
  ) async {
    var finished = false;

    await tester.pumpWidget(
      MaterialApp(
        home: SplashPage(
          bootstrapReady: false,
          onFinished: () => finished = true,
        ),
      ),
    );

    await tester.pump(const Duration(milliseconds: 320));
    await tester.pump(const Duration(milliseconds: 100));

    expect(finished, isFalse);
    expect(find.byType(SplashPage), findsOneWidget);
    expect(find.text('Menyiapkan data...'), findsNothing);

    await tester.pumpWidget(
      MaterialApp(
        home: SplashPage(
          bootstrapReady: true,
          onFinished: () => finished = true,
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 70));

    expect(finished, isTrue);
  });
}
