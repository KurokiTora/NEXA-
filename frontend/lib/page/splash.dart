import 'dart:async';

import 'package:flutter/material.dart';

import '../style/color_style.dart';
import '../style/text_style.dart';
import '../widgets/nexa_mark.dart';

/// Short brand animation (~0.45 s) mirroring the reference video:
///   0%  - 12%  X mark pops in (scale + fade)
///   12% - 38%  X mark grows and its color floods the whole screen
///   38% - 52%  flood fades away -> background returns, NEXA wordmark appears
///   52% - 66%  tagline fades + slides up
///   50% - 92%  loading line fills left -> right
///
/// The app starts this animation immediately (before storage/plugin setup).
/// The brand animation always lasts the same short time: startup work must not
/// stretch it. If startup takes longer, the parent shows a small loading gate
/// after the animation.
class SplashPage extends StatefulWidget {
  const SplashPage({
    super.key,
    required this.onFinished,
    this.bootstrapReady = true,
    this.bootstrapFailed = false,
    this.onRetry,
  });

  /// Called after the fade-out finishes, so the parent can swap in the app.
  final VoidCallback onFinished;
  final bool bootstrapReady;
  final bool bootstrapFailed;
  final VoidCallback? onRetry;

  @override
  State<SplashPage> createState() => _SplashPageState();
}

class _SplashPageState extends State<SplashPage> with TickerProviderStateMixin {
  late final AnimationController _controller;
  late final AnimationController _exitController;
  late final AnimationController _waitingController;
  final _watch = Stopwatch()..start();

  void _log(String label) =>
      debugPrint('[NEXA splash] $label @ ${_watch.elapsedMilliseconds} ms');

  late final Animation<double> _markScale; // pop in
  late final Animation<double> _markOpacity;
  late final Animation<double> _flood; // 0 -> 1 circle growth
  late final Animation<double> _floodFade; // 0 -> 1 flood disappears
  late final Animation<double> _logoOpacity;
  late final Animation<double> _logoScale;
  late final Animation<double> _taglineOpacity;
  late final Animation<Offset> _taglineSlide;
  late final Animation<double> _loading;
  bool _brandFinished = false;
  bool _fadeStarted = false;

  static const _duration = Duration(milliseconds: 300);
  static const _exitDuration = Duration(milliseconds: 60);

  static const _logoWidth = 210.0;
  static const _logoHeight = _logoWidth * 237 / 774;
  static const _markSize = _logoHeight;

  static const _loadingWidth = 160.0;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: _duration);
    _exitController = AnimationController(vsync: this, duration: _exitDuration);
    _waitingController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );

    Animation<double> iv(double a, double b, Curve c) => CurvedAnimation(
      parent: _controller,
      curve: Interval(a, b, curve: c),
    );

    // 1) X mark pops in
    _markScale = Tween<double>(
      begin: 0.4,
      end: 1.0,
    ).animate(iv(0.0, 0.12, Curves.easeOutBack));
    _markOpacity = iv(0.0, 0.08, Curves.easeOut);

    // 2) flood: color grows from the X until it covers the screen
    _flood = iv(0.12, 0.38, Curves.easeInOutCubic);

    // 3) flood fades out, wordmark appears
    _floodFade = iv(0.38, 0.52, Curves.easeOut);
    _logoOpacity = iv(0.42, 0.56, Curves.easeOut);
    _logoScale = Tween<double>(
      begin: 0.9,
      end: 1.0,
    ).animate(iv(0.42, 0.56, Curves.easeOutCubic));

    // 4) tagline + loading line
    _taglineOpacity = iv(0.52, 0.66, Curves.easeOut);
    _taglineSlide = Tween<Offset>(
      begin: const Offset(0, 0.3),
      end: Offset.zero,
    ).animate(iv(0.52, 0.66, Curves.easeOutCubic));
    _loading = iv(0.50, 0.92, Curves.easeInOut);

    _controller.forward();
    _log('animation started');
    _controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) unawaited(_finish());
    });
  }

  @override
  void didUpdateWidget(covariant SplashPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncWaitingAnimation();
    if (!oldWidget.bootstrapReady &&
        widget.bootstrapReady &&
        _brandFinished &&
        !widget.bootstrapFailed) {
      unawaited(_playFadeAndFinish());
    }
  }

  Future<void> _finish() async {
    _log('brand animation done');
    _brandFinished = true;
    _syncWaitingAnimation();
    if (!widget.bootstrapReady || widget.bootstrapFailed) return;
    await _playFadeAndFinish();
  }

  void _syncWaitingAnimation() {
    if (!_brandFinished || widget.bootstrapReady || widget.bootstrapFailed) {
      _waitingController.stop();
    } else if (!_waitingController.isAnimating) {
      _waitingController.repeat();
    }
  }

  Future<void> _playFadeAndFinish() async {
    if (_fadeStarted || !widget.bootstrapReady || widget.bootstrapFailed) {
      return;
    }
    _fadeStarted = true;
    _waitingController.stop();
    await _exitController.forward();
    if (mounted) {
      _log('hand-over');
      widget.onFinished();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    _exitController.dispose();
    _waitingController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.of(context).size;
    // Circle big enough to cover the screen from the center.
    final maxDiameter = size.longestSide * 2.2;

    return Scaffold(
      backgroundColor: AppColor.Background,
      body: AnimatedBuilder(
        animation: Listenable.merge([
          _controller,
          _exitController,
          _waitingController,
        ]),
        builder: (context, child) {
          final floodDiameter =
              _markSize * 0.6 + (maxDiameter - _markSize * 0.6) * _flood.value;
          final floodOpacity =
              (1 - _floodFade.value) * (_flood.value > 0 ? 1.0 : 0.0);

          return Opacity(
            opacity: 1 - _exitController.value,
            child: Stack(
              alignment: Alignment.center,
              children: [
                // Flood circle (X color covering the screen)
                Opacity(
                  opacity: floodOpacity,
                  child: OverflowBox(
                    minWidth: 0,
                    minHeight: 0,
                    maxWidth: double.infinity,
                    maxHeight: double.infinity,
                    child: Container(
                      width: floodDiameter,
                      height: floodDiameter,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        color: AppColor.Primary,
                      ),
                    ),
                  ),
                ),

                // X mark (hidden once the flood takes over)
                Opacity(
                  opacity: _markOpacity.value * (1 - _flood.value),
                  child: Transform.scale(
                    scale: _markScale.value * (1 + 2.0 * _flood.value),
                    child: NexaMark(size: _markSize),
                  ),
                ),

                // Wordmark + tagline + loading line
                Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Opacity(
                      opacity: _logoOpacity.value,
                      child: Transform.scale(
                        scale: _logoScale.value,
                        child: Image.asset(
                          'asset/image/Nexa_Logo.png',
                          width: _logoWidth,
                          fit: BoxFit.contain,
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Opacity(
                      opacity: _taglineOpacity.value,
                      child: Transform.translate(
                        offset: Offset(0, _taglineSlide.value.dy * 20),
                        child: Text(
                          'Your Intelligent Academic Companion',
                          style: AppTextStyles.body.copyWith(
                            fontSize: 12,
                            color: AppColor.Primary.withValues(alpha: 0.7),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 28),
                    Opacity(
                      opacity: _taglineOpacity.value,
                      child: Container(
                        width: _loadingWidth,
                        height: 3,
                        decoration: BoxDecoration(
                          color: AppColor.Primary.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(2),
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(2),
                          child: LayoutBuilder(
                            builder: (context, constraints) {
                              final isWaiting =
                                  _brandFinished &&
                                  !widget.bootstrapReady &&
                                  !widget.bootstrapFailed;
                              if (isWaiting) {
                                return Align(
                                  alignment: Alignment(
                                    -1 + 2 * _waitingController.value,
                                    0,
                                  ),
                                  child: Container(
                                    width: 44,
                                    color: AppColor.Primary,
                                  ),
                                );
                              }
                              return Align(
                                alignment: Alignment.centerLeft,
                                child: Container(
                                  width: widget.bootstrapFailed
                                      ? constraints.maxWidth
                                      : constraints.maxWidth * _loading.value,
                                  color: AppColor.Primary,
                                ),
                              );
                            },
                          ),
                        ),
                      ),
                    ),
                    if (widget.bootstrapFailed) ...[
                      const SizedBox(height: 14),
                      const Text(
                        'Unable to start the app.',
                        style: TextStyle(color: AppColor.Primary),
                      ),
                      if (widget.onRetry != null)
                        TextButton(
                          onPressed: widget.onRetry,
                          child: const Text('Retry'),
                        ),
                    ],
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
