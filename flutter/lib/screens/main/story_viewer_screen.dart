import '../../widgets/sized_image.dart';
import '../../widgets/story_image.dart';
/// Story Viewer Screen - Modern Instagram/Telegram style story viewer
/// Immersive fullscreen canvas, frosted glass details card, interactive links, and gesture navigation.

import 'dart:async';
import 'dart:ui';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../models/api_models.dart';
import '../../providers/story_provider.dart';
import '../../providers/story_sound_provider.dart';
import '../../services/story_music.dart';

class StoryViewerScreen extends ConsumerStatefulWidget {
  final List<Story> stories;
  final int initialIndex;

  const StoryViewerScreen({
    Key? key,
    required this.stories,
    this.initialIndex = 0,
  }) : super(key: key);

  @override
  ConsumerState<StoryViewerScreen> createState() => _StoryViewerScreenState();
}

class _StoryViewerScreenState extends ConsumerState<StoryViewerScreen> {
  late PageController _pageController;
  late int _currentIndex;
  Timer? _progressTimer;
  final _progress = ValueNotifier<double>(0);
  Drag? _drag;
  int _dragStartIndex = 0;
  double _dragDistance = 0;
  int _fingers = 0;

  /// История, на которой остановилась прокрутка; [_currentIndex] меняется уже на середине свайпа.
  late int _shownIndex;
  Timer? _holdTimer;
  bool _held = false;
  bool _openingLink = false;
  bool _inBackground = false;
  bool _closing = false;
  late final StoryMusic _music;
  late final AppLifecycleListener _lifecycle;

  /// Секунд на историю; с музыкой дольше, иначе трек обрывается на вступлении.
  static const _silentDuration = 6;
  static const _musicDuration = 15;

  /// История стоит, пока на экране палец или открывается ссылка. С экранным диктором
  /// она не листается сама: текст могут не успеть дослушать.
  bool get _isPaused =>
      _fingers > 0 ||
      _openingLink ||
      _inBackground ||
      MediaQuery.accessibleNavigationOf(context);

  @override
  void initState() {
    super.initState();
    _currentIndex = widget.initialIndex;
    _shownIndex = _currentIndex;
    _pageController = PageController(initialPage: _currentIndex);
    _music = ref.read(storyMusicProvider)();
    _lifecycle = AppLifecycleListener(
      onHide: () => _setInBackground(true),
      onShow: () => _setInBackground(false),
    );
    _startProgress();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _markCurrentAsViewed();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncMusic();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _music.dispose();
    _progressTimer?.cancel();
    _holdTimer?.cancel();
    _progress.dispose();
    _pageController.dispose();
    super.dispose();
  }

  void _setInBackground(bool value) {
    _inBackground = value;
    _syncMusic();
  }

  /// Трек истории; как и сервер, приложение принимает только https.
  static String? _musicUrl(Story story) {
    final url = story.musicUrl?.trim();
    final uri = url == null ? null : Uri.tryParse(url);
    return uri != null && uri.scheme == 'https' && uri.host.isNotEmpty ? url : null;
  }

  /// Вызывается при каждом событии, от которого зависит звук. Касание короче удержания
  /// музыку не прерывает: иначе она заикалась бы на каждой кнопке.
  void _syncMusic() {
    if (widget.stories.isEmpty) return;
    // Пауза на Android не возвращает звук другому приложению, поэтому надолго плеер освобождается
    final silent = _closing ||
        _inBackground ||
        ref.read(storyMutedProvider) ||
        MediaQuery.accessibleNavigationOf(context);
    _music.update(
      silent ? null : _musicUrl(widget.stories[_shownIndex]),
      playing: !silent && !_openingLink && !(_held && _fingers > 0),
    );
  }

  int get _storyDuration =>
      _musicUrl(widget.stories[_shownIndex]) != null && !ref.read(storyMutedProvider)
          ? _musicDuration
          : _silentDuration;

  void _startProgress() {
    _progress.value = 0;
    _progressTimer?.cancel();

    _progressTimer = Timer.periodic(const Duration(milliseconds: 50), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }

      final scrolling = _pageController.hasClients &&
          _pageController.position.isScrollingNotifier.value;
      if (!_isPaused && !scrolling) {
        _progress.value += 0.05 / _storyDuration;
        if (_progress.value >= 1.0) {
          timer.cancel();
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              _nextStory();
            }
          });
        }
      }
    });
  }

  /// Повторный вызов во время закрытия не должен закрыть экран под плеером.
  void _close() {
    if (!(ModalRoute.of(context)?.isCurrent ?? false)) return;
    _progressTimer?.cancel();
    Navigator.of(context).pop();
  }

  void _nextStory() {
    if (!mounted) return;

    if (_currentIndex < widget.stories.length - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      _progressTimer?.cancel();
      _close();
    }
  }

  void _previousStory() {
    if (_currentIndex > 0) {
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      _startProgress();
    }
  }

  void _onDragStart(DragStartDetails details) {
    _dragStartIndex = _currentIndex;
    _dragDistance = 0;
    _drag = _pageController.position.drag(details, () => _drag = null);
  }

  void _onDragUpdate(DragUpdateDetails details) {
    _dragDistance += details.delta.dx;
    _drag?.update(details);
  }

  void _onDragEnd(DragEndDetails details) {
    _drag?.end(details);
    final velocity = details.primaryVelocity ?? 0;
    final forward = velocity < -300 || (_dragDistance < -80 && velocity <= 300);
    if (forward && _dragStartIndex == widget.stories.length - 1) _nextStory();
  }

  void _onPageChanged(int index) {
    setState(() {
      _currentIndex = index;
    });
  }

  bool _onScrollEnd(ScrollEndNotification _) {
    if (_shownIndex != _currentIndex) {
      setState(() => _shownIndex = _currentIndex);
      _syncMusic();
      _startProgress();
      _markCurrentAsViewed();
    }
    return false;
  }

  void _onPointerDown(PointerDownEvent _) {
    if (_fingers++ > 0) return;
    _held = false;
    _holdTimer?.cancel();
    _holdTimer = Timer(kLongPressTimeout, () {
      _held = true;
      _syncMusic();
    });
  }

  void _onPointerUp(PointerEvent _) {
    if (--_fingers > 0) return;
    _holdTimer?.cancel();
    _syncMusic();
  }

  void _markCurrentAsViewed() {
    if (widget.stories.isEmpty) return;
    final story = widget.stories[_currentIndex];
    ref.read(storyProvider.notifier).markAsViewed(story.id);
  }

  Future<void> _toggleLike(Story story, bool liked) async {
    HapticFeedback.lightImpact();
    // Плеер может закрыться раньше ответа: сообщение об отказе покажет экран под ним
    final messenger = ScaffoldMessenger.of(context);
    final error = AppLocalizations.of(context).translate('storyLikeError');
    if (await ref.read(storyProvider.notifier).setLiked(story.id, !liked)) return;
    if (!messenger.mounted) return;
    messenger.showSnackBar(
      SnackBar(
        content: Text(error),
        backgroundColor: AppColors.primaryRed,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    );
  }

  Future<void> _launchURL(String url) async {
    _openingLink = true;
    _syncMusic();
    var opened = false;
    try {
      final uri = Uri.parse(url);
      if (await canLaunchUrl(uri)) {
        opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                  AppLocalizations.of(context).translate('storyLinkError')),
              backgroundColor: AppColors.primaryRed,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12)),
            ),
          );
        }
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
                AppLocalizations.of(context).translate('storyLinkInvalid')),
            backgroundColor: AppColors.primaryRed,
            behavior: SnackBarBehavior.floating,
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
        );
      }
    } finally {
      _openingLink = false;
      // Браузер открывается чуть позже ответа: музыку вернёт onShow или касание
      if (mounted && !opened) _syncMusic();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.stories.isEmpty) {
      return const Scaffold(backgroundColor: Colors.black);
    }

    ref.listen(storyMutedProvider, (_, __) => _syncMusic());
    final story = widget.stories[_currentIndex];

    return PopScope(
      // Закрытие длится 300 мс: музыка не должна играть поверх главной
      onPopInvokedWithResult: (didPop, _) {
        _closing = didPop;
        _syncMusic();
      },
      child: Scaffold(
      backgroundColor: Colors.black,
      body: _withCommands(
        story: story,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // PageView Background Images / Content
            NotificationListener<ScrollEndNotification>(
              onNotification: _onScrollEnd,
              child: PageView.builder(
                controller: _pageController,
                onPageChanged: _onPageChanged,
                // Свайп ведёт _onDragUpdate: слои поверх PageView не пропускают к нему жесты
                physics: const NeverScrollableScrollPhysics(
                    parent: ClampingScrollPhysics()),
                itemCount: widget.stories.length,
                itemBuilder: (context, index) {
                  return _buildStoryVisual(widget.stories[index]);
                },
              ),
            ),

            // Subtle dark gradients top & bottom for readability
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              height: 160,
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.black.withOpacity(0.75),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),

            Positioned(
              bottom: 0,
              left: 0,
              right: 0,
              height: 240,
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [
                      Colors.black.withOpacity(0.85),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),

            // Top Header: Progress bars & School brand pill
            SafeArea(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Progress Bars
                  Padding(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    child: ValueListenableBuilder<double>(
                        valueListenable: _progress,
                        builder: (context, progress, _) => Row(
                              children: List.generate(
                                widget.stories.length,
                                (index) => Expanded(
                                  child: Container(
                                    height: 3.5,
                                    margin: const EdgeInsets.symmetric(
                                        horizontal: 2.5),
                                    decoration: BoxDecoration(
                                      color: Colors.white.withOpacity(0.3),
                                      borderRadius: BorderRadius.circular(3),
                                    ),
                                    child: FractionallySizedBox(
                                      alignment: Alignment.centerLeft,
                                      widthFactor: index == _shownIndex
                                          ? progress.clamp(0.0, 1.0)
                                          : (index < _shownIndex ? 1.0 : 0.0),
                                      child: Container(
                                        decoration: BoxDecoration(
                                          color: Colors.white,
                                          borderRadius:
                                              BorderRadius.circular(3),
                                          boxShadow: [
                                            BoxShadow(
                                              color:
                                                  Colors.white.withOpacity(0.5),
                                              blurRadius: 4,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            )),
                  ),

                  // Header Info & Close
                  Padding(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: const LinearGradient(
                              colors: [Color(0xFFBA1A1A), Color(0xFF6B0000)],
                            ),
                            border: Border.all(
                                color: Colors.white.withOpacity(0.6),
                                width: 1.5),
                          ),
                          child: const Icon(
                            LucideIcons.graduationCap,
                            color: Colors.white,
                            size: 20,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                AppLocalizations.of(context)
                                    .translate('appName'),
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: -0.2,
                                ),
                              ),
                              Text(
                                AppLocalizations.of(context)
                                    .translate('storyOfficial'),
                                style: TextStyle(
                                  color: Colors.white.withOpacity(0.75),
                                  fontSize: 11,
                                  fontWeight: FontWeight.w400,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_musicUrl(story) != null &&
                            !MediaQuery.accessibleNavigationOf(context))
                          _buildSoundButton(),
                        IconButton(
                          tooltip:
                              AppLocalizations.of(context).translate('close'),
                          icon: _headerIcon(LucideIcons.x),
                          onPressed: () {
                            HapticFeedback.lightImpact();
                            _close();
                          },
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Frosted Glass Bottom Overlay Card (Modern Instagram/Apple UI)
            Positioned(
              left: 16,
              right: 16,
              bottom: 28,
              child: SafeArea(
                top: false,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(24),
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                    child: Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: Colors.black.withOpacity(0.55),
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(
                          color: Colors.white.withOpacity(0.18),
                          width: 1,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withOpacity(0.3),
                            blurRadius: 20,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Story Title & like
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  story.title,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: -0.3,
                                    height: 1.25,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              _buildLikeButton(story),
                            ],
                          ),
                          if (story.description.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            Text(
                              story.description,
                              maxLines: 4,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: Colors.white.withOpacity(0.88),
                                fontSize: 13.5,
                                height: 1.45,
                                letterSpacing: -0.1,
                              ),
                            ),
                          ],

                          // Interactive Link Button (if link present)
                          if (story.linkUrl != null &&
                              story.linkUrl!.trim().isNotEmpty) ...[
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              child: ElevatedButton.icon(
                                onPressed: () =>
                                    _launchURL(story.linkUrl!.trim()),
                                icon: const Icon(LucideIcons.arrowUpRight,
                                    size: 16),
                                label: Text(
                                  story.linkText?.trim().isNotEmpty == true
                                      ? story.linkText!.trim()
                                      : AppLocalizations.of(context)
                                          .translate('storyMore'),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -0.1,
                                  ),
                                ),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFFBA1A1A),
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(
                                      vertical: 13, horizontal: 16),
                                  elevation: 4,
                                  shadowColor:
                                      const Color(0xFFBA1A1A).withOpacity(0.4),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      ),
    );
  }

  /// Жесты плеера и их замена для клавиатуры и экранного диктора.
  Widget _withCommands({required Story story, required Widget child}) {
    final loc = AppLocalizations.of(context);
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.arrowRight): _nextStory,
        const SingleActivator(LogicalKeyboardKey.arrowLeft): _previousStory,
        const SingleActivator(LogicalKeyboardKey.escape): _close,
      },
      child: Focus(
        autofocus: true,
        child: Semantics(
          container: true,
          explicitChildNodes: true,
          label:
              '${story.title}, ${_currentIndex + 1}/${widget.stories.length}',
          customSemanticsActions: {
            CustomSemanticsAction(label: loc.translate('storyNext')):
                _nextStory,
            if (_currentIndex > 0)
              CustomSemanticsAction(label: loc.translate('storyPrevious')):
                  _previousStory,
          },
          child: Listener(
            onPointerDown: _onPointerDown,
            onPointerUp: _onPointerUp,
            onPointerCancel: _onPointerUp,
            child: GestureDetector(
              excludeFromSemantics: true,
              onHorizontalDragStart: _onDragStart,
              onHorizontalDragUpdate: _onDragUpdate,
              onHorizontalDragEnd: _onDragEnd,
              onHorizontalDragCancel: () => _drag?.cancel(),
              onVerticalDragEnd: (details) {
                // Swipe down to dismiss
                if ((details.primaryVelocity ?? 0) > 300) {
                  HapticFeedback.lightImpact();
                  _close();
                }
              },
              onTapUp: (details) {
                if (_held) return; // отпустили после удержания
                final width = MediaQuery.sizeOf(context).width;
                if (details.globalPosition.dx < width * 0.3) {
                  _previousStory();
                } else {
                  _nextStory();
                }
              },
              child: child,
            ),
          ),
        ),
      ),
    );
  }

  Widget _headerIcon(IconData icon) => Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: Colors.black.withOpacity(0.4),
          shape: BoxShape.circle,
          border: Border.all(color: Colors.white.withOpacity(0.2)),
        ),
        child: Icon(icon, color: Colors.white, size: 18),
      );

  Widget _buildSoundButton() {
    final muted = ref.watch(storyMutedProvider);
    return IconButton(
      tooltip: AppLocalizations.of(context)
          .translate(muted ? 'storyUnmute' : 'storyMute'),
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      icon: _headerIcon(muted ? LucideIcons.volumeX : LucideIcons.volume2),
      onPressed: () {
        HapticFeedback.lightImpact();
        ref.read(storyMutedProvider.notifier).toggle();
      },
    );
  }

  Widget _buildLikeButton(Story story) {
    // Открытый плеер держит снимок списка, свежий лайк — в провайдере
    final liked = ref.watch(storyProvider.select((state) => state.items
        .firstWhere((s) => s.id == story.id, orElse: () => story)
        .liked));
    return IconButton(
      tooltip: AppLocalizations.of(context)
          .translate(liked ? 'storyUnlike' : 'storyLike'),
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      icon: Icon(
        liked ? Icons.favorite : Icons.favorite_border,
        color: liked ? const Color(0xFFFF5A5F) : Colors.white,
        size: 26,
      ),
      onPressed: () => _toggleLike(story, liked),
    );
  }

  Widget _buildStoryVisual(Story story) {
    final image = storyImage(story.imageUrl);
    if (image == null) return _buildDefaultBackground(story.title);
    return Image(image: sizedImage(context, image, MediaQuery.sizeOf(context)), fit: BoxFit.cover,
      errorBuilder: (_, __, ___) => _buildDefaultBackground(story.title));
  }

  Widget _buildDefaultBackground(String title) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF8B0000), // Primakov Deep Red
            Color(0xFF38000A), // Rich Bordeaux Dark
            Color(0xFF1A0005), // Night
          ],
        ),
      ),
      child: Center(
        child: Container(
          width: 140,
          height: 140,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: Colors.white.withOpacity(0.06),
            border: Border.all(color: Colors.white.withOpacity(0.15)),
          ),
          child: const Icon(
            LucideIcons.graduationCap,
            size: 64,
            color: Colors.white38,
          ),
        ),
      ),
    );
  }
}
