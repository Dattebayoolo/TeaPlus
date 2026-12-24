'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback, use } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getFullMediaDetails } from '@/services/tmdb';
import type { FullMediaDetail } from '@/types/media';
import { useProviders } from '@/context/ProviderContext';
import { useProfile } from '@/context/ProfileContext';
import { useWatchlist } from '@/context/WatchlistContext';
import type { ProviderVideoSource } from '@/types/provider';
import {
  verifyStreamPackets,
  type PacketVerificationProgress,
  type PacketVerificationResult,
} from '@/services/streamVerifier';
import {
  ChevronLeftIcon,
  PlayIcon,
  PauseIcon,
  Rewind10Icon,
  Forward10Icon,
  VolumeHighIcon,
  VolumeMuteIcon,
  FullscreenIcon,
  FullscreenExitIcon,
  SubtitlesIcon,
  PuzzleIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  ListIcon,
  ToggleGoldBadgeIcon,
} from '@/components/Icons';
import { WatchLoadingScreen } from '@/components/WatchLoadingScreen';

declare global {
  interface Window {
    Hls?: any;
  }
}

function isMatroskaSource(value: string) {
  // Some sources put the filename in a signed query or inside a proxy URL.
  // Decode for detection only so the original playback URL remains unchanged.
  for (let i = 0; i < 4; i++) {
    if (/\.mkv(?=[?#&%"'\s]|$)/i.test(value)) return true;
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    } catch {
      break;
    }
  }
  return false;
}

/**
 * Probe candidate streams in order and return the first one that passes the
 * packet-verification test. Shared by the auto-scan, backup-provider and
 * manual-switch flows so the "verify each source, take the first that streams
 * real bytes" logic lives in exactly one place.
 */
async function pickVerifiedSource(
  sources: ProviderVideoSource[],
  opts: {
    onProgress?: (progress: PacketVerificationProgress) => void;
    onCandidateStart?: (index: number, total: number) => void;
  } = {},
): Promise<{ source: ProviderVideoSource; info: PacketVerificationResult } | null> {
  for (let i = 0; i < sources.length; i++) {
    opts.onCandidateStart?.(i, sources.length);
    const info = await verifyStreamPackets(sources[i], opts.onProgress);
    if (info.ok) return { source: sources[i], info };
  }
  return null;
}

export default function WatchPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const mediaId = resolvedParams.id;
  const router = useRouter();
  const searchParams = useSearchParams();

  const seasonParam = searchParams.get('season');
  const episodeParam = searchParams.get('episode');

  const { installedProviders, resolveProviderStream, resolveAllProviders } = useProviders();
  const { profile } = useProfile();
  const { playbackPositions, savePlaybackPosition } = useWatchlist();
  const resumedKeyRef = useRef('');
  const lastSaveRef = useRef(0);

  // Active enabled extensions from the extensions page
  const enabledExtensions = useMemo(
    () => installedProviders.filter((p) => p.isEnabled),
    [installedProviders],
  );

  const [detail, setDetail] = useState<FullMediaDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(true);
  const [detailError, setDetailError] = useState(false);

  // Player state
  const [selectedSeason, setSelectedSeason] = useState<number>(
    seasonParam ? parseInt(seasonParam, 10) : 1,
  );
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    episodeParam ? parseInt(episodeParam, 10) : 1,
  );

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [isResolvingStream, setIsResolvingStream] = useState(true);
  // Auto-scan state: true = initial scan across all providers
  const [isAutoScanning, setIsAutoScanning] = useState(true);
  const [, setScanStep] = useState<string>('Finding best source...');
  const [scanProgress, setScanProgress] = useState(0); // 0-100
  /** IDs of providers that have already finished (success or fail) during auto-scan */
  const [, setFinishedProviderIds] = useState<Set<string>>(new Set());
  const [, setWinnerProviderId] = useState<string>('');
  const [selectedSource, setSelectedSource] = useState<ProviderVideoSource | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  // Data packets receiving & verification states
  const [, setPacketStatus] = useState<'idle' | 'testing' | 'receiving' | 'verified' | 'retrying'>(
    'idle',
  );
  const [, setPacketBytes] = useState<number>(0);
  const [, setPacketRate] = useState<string>('0 KB/s');

  // Video playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPreBuffering, setIsPreBuffering] = useState(true);
  const [playbackError, setPlaybackError] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [playbackAttempt, setPlaybackAttempt] = useState(0);
  const [transcodeRequested, setTranscodeRequested] = useState(false);
  const isTranscoding =
    !!selectedSource &&
    selectedSource.container !== 'iframe' &&
    (transcodeRequested || isMatroskaSource(selectedSource.url));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [transcodeStart, setTranscodeStart] = useState(0);
  const [transcodeDuration, setTranscodeDuration] = useState(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showExtensionsMenu, setShowExtensionsMenu] = useState(false);
  const [showSubtitlesMenu, setShowSubtitlesMenu] = useState(false);
  const [showEpisodesDrawer, setShowEpisodesDrawer] = useState(false);
  const [selectedSubLang, setSelectedSubLang] = useState<string>('off');
  useEffect(() => {
    const preferred = profile.subtitleDefault;
    const track =
      preferred === 'off'
        ? undefined
        : selectedSource?.subtitles?.find(
            (sub) => sub.lang.toLowerCase().split(/[-_]/)[0] === preferred,
          );
    setSelectedSubLang(track?.lang || 'off');
  }, [selectedSource, profile.subtitleDefault]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Tracks the mounted <video> element as state so the stream-attach effect
  // re-runs once the element actually exists. During auto-scan the video is not
  // in the DOM yet (the loading screen renders instead), so keying the effect on
  // the source alone ran it while videoRef.current was still null and returned
  // early — the stream was never attached, leaving a black player stuck at 0:00.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!videoEl) return;
    videoEl.volume = profile.defaultVolume;
    videoEl.muted = profile.defaultVolume === 0;
    setVolume(profile.defaultVolume);
    setIsMuted(videoEl.muted);
  }, [videoEl, profile.defaultVolume]);
  const attachVideoEl = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    setVideoEl(el);
    if (el) setIsPreBuffering(el.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
  }, []);
  const hlsRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideControlsTimeout = useRef<any>(null);
  // Guard: stores "mediaId:episode" of the last started scan.
  // Using a compound key avoids the effect-ordering race where the old boolean
  // reset effect ran AFTER the scan effect (both triggered by selectedEpisode),
  // causing episode changes to silently skip re-scanning.
  const lastScanKeyRef = useRef<string>('');

  // 1. Fetch Media Details
  useEffect(() => {
    let isMounted = true;
    setIsLoadingDetail(true);
    setDetailError(false);

    getFullMediaDetails(mediaId)
      .then((data) => {
        if (!isMounted) return;
        setDetail(data);
        if (seasonParam) setSelectedSeason(parseInt(seasonParam, 10));
        else if (data.currentSeason) setSelectedSeason(data.currentSeason);
        if (episodeParam) setSelectedEpisode(parseInt(episodeParam, 10));
      })
      .catch((err) => {
        console.error('Failed to load media detail:', err);
        if (isMounted) setDetailError(true);
      })
      .finally(() => {
        if (isMounted) setIsLoadingDetail(false);
      });

    return () => {
      isMounted = false;
    };
  }, [mediaId, seasonParam, episodeParam]);

  // ── Providers that will actually be queried for this content type ────────────
  // Mirrors the filter in resolveAllProviders: anime providers only run when
  // the content has the 'Animation' TMDB genre. This prevents pips from
  // showing for providers that won't actually be queried.
  const scanProviders = useMemo(() => {
    const isAnimeContent = (detail?.genres ?? []).some((g) => g.toLowerCase() === 'animation');
    return enabledExtensions.filter((p) => {
      if (p.type === 'anime' && !isAnimeContent) return false;
      return true;
    });
  }, [enabledExtensions, detail]);

  // 2. Parallel auto-scan — all providers race simultaneously
  useEffect(() => {
    if (!detail) return;

    if (scanProviders.length === 0) {
      setIsAutoScanning(false);
      setIsResolvingStream(false);
      setStatusMessage(
        'No extensions added. Please install or enable extensions to start watching.',
      );
      return;
    }

    // Key-based guard: only re-scan when the actual content+episode changes,
    // not when callback references refresh (unless the set of providers changed).
    const scanKey = `${mediaId}:${selectedEpisode}:${scanProviders.map((p) => p.id).join(',')}`;
    if (lastScanKeyRef.current === scanKey) return;
    lastScanKeyRef.current = scanKey;

    let isMounted = true;
    setIsAutoScanning(true);
    setIsResolvingStream(true);
    setScanProgress(5);
    setFinishedProviderIds(new Set());
    setWinnerProviderId('');
    setPacketStatus('idle');
    setPacketBytes(0);
    setPacketRate('0 KB/s');
    setScanStep(`Checking ${scanProviders.length} sources in parallel...`);

    const total = scanProviders.length;
    let finishedCount = 0;

    resolveAllProviders(
      detail.title,
      detail.type,
      selectedEpisode,
      (providerId, _idx, _total) => {
        if (!isMounted) return;
        finishedCount++;
        const pct = Math.min(85, Math.round((finishedCount / total) * 85));
        setScanProgress(pct);
        setFinishedProviderIds((prev) => new Set([...prev, providerId]));
      },
      detail.genres ?? [],
    )
      .then(async (winner) => {
        if (!isMounted) return;
        if (winner && winner.sources.length > 0) {
          const prov = scanProviders.find((e) => e.id === winner.providerId);
          const provName = prov?.name || winner.providerId;

          setScanStep(`Found source on ${provName}. Receiving data packets...`);
          setPacketStatus('receiving');

          // Verify data packets on winner sources
          const verified = await pickVerifiedSource(winner.sources, {
            onCandidateStart: (idx) => {
              if (!isMounted) return;
              if (idx > 0) setScanStep(`Mirror 1 dropped packets. Probing mirror ${idx + 1}...`);
            },
            onProgress: (prog) => {
              if (!isMounted) return;
              setPacketBytes(prog.bytesReceived);
              setPacketRate(prog.rateStr);
              if (prog.stage === 'receiving') {
                setPacketStatus('receiving');
              }
            },
          });

          if (verified) {
            const validSource = verified.source;
            const packetInfo = verified.info;
            setPacketStatus('verified');
            setPacketBytes(packetInfo.bytesReceived);
            setScanProgress(100);
            setWinnerProviderId(winner.providerId);
            setScanStep(
              `Data packets confirmed (${(packetInfo.bytesReceived / 1024).toFixed(0)} KB)! Starting stream...`,
            );

            setSelectedSource(validSource);
            setSelectedProviderId(winner.providerId);
            setStatusMessage('');

            setTimeout(() => {
              if (isMounted) {
                setIsAutoScanning(false);
                setIsResolvingStream(false);
              }
            }, 600);
            return;
          }

          // If winner's sources failed packet test (broken stream on winner provider):
          setPacketStatus('retrying');
          setScanStep(`${provName} stream broken. Re-routing to backup providers...`);
          setFinishedProviderIds((prev) => new Set([...prev, winner.providerId]));

          // Test remaining enabled providers sequentially
          const backupProviders = scanProviders.filter((p) => p.id !== winner.providerId);
          for (const bp of backupProviders) {
            if (!isMounted) return;
            setScanStep(`Connecting to backup provider: ${bp.name}...`);
            try {
              const res = await resolveProviderStream(
                bp.id,
                detail.title,
                detail.type,
                selectedEpisode,
              );
              setFinishedProviderIds((prev) => new Set([...prev, bp.id]));
              if (res.sources && res.sources.length > 0) {
                setScanStep(`Receiving data packets from ${bp.name}...`);
                const backupVerified = await pickVerifiedSource(res.sources, {
                  onProgress: (prog) => {
                    if (!isMounted) return;
                    setPacketBytes(prog.bytesReceived);
                    setPacketRate(prog.rateStr);
                    setPacketStatus('receiving');
                  },
                });

                if (backupVerified) {
                  setPacketStatus('verified');
                  setPacketBytes(backupVerified.info.bytesReceived);
                  setScanProgress(100);
                  setWinnerProviderId(bp.id);
                  setScanStep(`Data packets verified on ${bp.name}! Starting stream...`);

                  setSelectedSource(backupVerified.source);
                  setSelectedProviderId(bp.id);
                  setStatusMessage('');

                  setTimeout(() => {
                    if (isMounted) {
                      setIsAutoScanning(false);
                      setIsResolvingStream(false);
                    }
                  }, 600);
                  return;
                }
              }
            } catch {
              // continue to next backup provider
            }
          }

          // If all providers failed packet test:
          setPacketStatus('retrying');
          setScanProgress(100);
          setScanStep('No working stream found across active providers.');
          setSelectedSource(null);
          setStatusMessage(
            `All streams for "${detail.title}" failed data packet test. Please install more extensions.`,
          );
          setIsAutoScanning(false);
          setIsResolvingStream(false);
        } else {
          setPacketStatus('idle');
          setScanProgress(100);
          setScanStep('No working source found.');
          setSelectedSource(null);
          setStatusMessage(
            `No working stream found for "${detail.title}". Install more extensions or check your connection.`,
          );
          setIsAutoScanning(false);
          setIsResolvingStream(false);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setPacketStatus('retrying');
        setScanProgress(100);
        setScanStep('Scan failed.');
        setIsAutoScanning(false);
        setIsResolvingStream(false);
      });

    return () => {
      isMounted = false;
    };
  }, [detail, enabledExtensions, selectedEpisode, resolveAllProviders, scanProviders, mediaId]);

  // When user manually switches extension, re-resolve with packet verification
  useEffect(() => {
    if (!selectedProviderId || !detail || isAutoScanning) return;

    let isMounted = true;
    setIsResolvingStream(true);
    const providerObj = enabledExtensions.find((p) => p.id === selectedProviderId);
    const providerName = providerObj?.name || selectedProviderId;
    setStatusMessage(`Switching to ${providerName}...`);

    resolveProviderStream(selectedProviderId, detail.title, detail.type, selectedEpisode)
      .then(async (result) => {
        if (!isMounted) return;
        if (result.sources && result.sources.length > 0) {
          setStatusMessage(`Receiving data packets from ${providerName}...`);
          const verified = await pickVerifiedSource(result.sources);

          if (verified) {
            setSelectedSource(verified.source);
            setStatusMessage('');
          } else {
            setStatusMessage(`Stream on ${providerName} is broken (0 packets received).`);
          }
        } else {
          setSelectedSource(null);
          setStatusMessage(`No stream on ${providerName}. Try another extension.`);
        }
      })
      .catch(() => {
        if (isMounted) {
          setSelectedSource(null);
          setStatusMessage(`Error loading from ${providerName}.`);
        }
      })
      .finally(() => {
        if (isMounted) setIsResolvingStream(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProviderId]);

  useEffect(() => {
    setPlaybackError(false);
    setCopyStatus('idle');
    setIsPreBuffering(true);
  }, [selectedSource, playbackAttempt, isTranscoding]);

  useEffect(() => {
    setTranscodeRequested(false);
  }, [selectedSource]);

  useEffect(() => {
    if (
      !selectedSource ||
      selectedSource.container === 'iframe' ||
      !isPreBuffering ||
      playbackError
    )
      return;
    const timeout = window.setTimeout(() => {
      setPlaybackError(true);
      setIsPreBuffering(false);
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    }, 10000);
    return () => window.clearTimeout(timeout);
  }, [selectedSource, isPreBuffering, playbackError, playbackAttempt]);

  const copyPlaybackUrl = async () => {
    if (!selectedSource) return;
    try {
      await navigator.clipboard.writeText(new URL(selectedSource.url, window.location.href).href);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  };

  useEffect(() => {
    resumedKeyRef.current = '';
    lastSaveRef.current = 0;
    setTranscodeStart(0);
    setTranscodeDuration(0);
    setCurrentTime(0);
    setDuration(0);
  }, [mediaId, selectedSeason, selectedEpisode, selectedSource, isTranscoding]);

  useEffect(() => {
    if (!isTranscoding || !selectedSource) return;
    const controller = new AbortController();
    const url = new URL(selectedSource.url, window.location.href).href;
    fetch(`/api/transcode/info?url=${encodeURIComponent(url)}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data: { duration?: number | null }) => {
        if (typeof data.duration === 'number' && data.duration > 0) {
          setTranscodeDuration(data.duration);
          setDuration(data.duration);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isTranscoding, selectedSource]);

  // 5. Attach video stream via HLS
  // Depends on `videoEl` (the mounted element) as well as the source, so it
  // runs again once the player mounts after the loading screen is dismissed.
  useEffect(() => {
    if (!selectedSource || selectedSource.container === 'iframe') {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    const video = videoEl;
    if (!video) return;

    const playbackUrl = isTranscoding
      ? `/api/transcode?url=${encodeURIComponent(new URL(selectedSource.url, window.location.href).href)}&start=${transcodeStart}`
      : selectedSource.url;

    if (!isTranscoding && selectedSource.url.includes('.m3u8')) {
      if (window.Hls && window.Hls.isSupported()) {
        if (hlsRef.current) hlsRef.current.destroy();
        const hls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
        hls.loadSource(selectedSource.url);
        hls.attachMedia(video);
        hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {});
          setIsPlaying(true);
        });
        hls.on(window.Hls.Events.ERROR, (_event: unknown, data: { fatal?: boolean }) => {
          if (data.fatal) {
            setPlaybackError(true);
            setIsPreBuffering(false);
          }
        });
        hlsRef.current = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = selectedSource.url;
        video.play().catch(() => {});
        setIsPlaying(true);
      }
    } else {
      video.src = playbackUrl;
      video.play().catch(() => {});
      setIsPlaying(true);
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [selectedSource, videoEl, playbackAttempt, isTranscoding, transcodeStart]);

  // Subtitle track selection synchronization
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;

    for (let i = 0; i < video.textTracks.length; i++) {
      const track = video.textTracks[i];
      if (selectedSubLang === 'off') {
        track.mode = 'disabled';
      } else if (track.language === selectedSubLang) {
        track.mode = 'showing';
      } else {
        track.mode = 'disabled';
      }
    }
  }, [selectedSubLang, videoEl, selectedSource]);

  // 6. Ambient Controls Auto-Hiding
  const triggerActivity = () => {
    setShowControls(true);
    if (hideControlsTimeout.current) clearTimeout(hideControlsTimeout.current);

    if (isPlaying && !showExtensionsMenu && !showSubtitlesMenu && !showEpisodesDrawer) {
      hideControlsTimeout.current = setTimeout(() => {
        setShowControls(false);
      }, 3500);
    }
  };

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (hideControlsTimeout.current) clearTimeout(hideControlsTimeout.current);
    } else {
      triggerActivity();
    }
  }, [isPlaying, showExtensionsMenu, showSubtitlesMenu, showEpisodesDrawer]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const seekTo = (time: number) => {
    const video = videoRef.current;
    if (!video) return;
    const limit = Number.isFinite(duration) && duration > 0 ? duration : 0;
    if (!limit) return;
    const target = Math.max(0, Math.min(time, Math.max(0, limit - 0.1)));
    if (isTranscoding) setTranscodeStart(target);
    else video.currentTime = target;
    setCurrentTime(target);
  };

  const skipTime = (seconds: number) => seekTo(currentTime + seconds);

  const savePosition = (finished = false) => {
    const video = videoRef.current;
    if (!video) return;
    const length = isTranscoding ? transcodeDuration : video.duration;
    const time = finished ? length : (isTranscoding ? transcodeStart : 0) + video.currentTime;
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(time)) return;
    const now = Date.now();
    if (!finished && now - lastSaveRef.current < 5000) return;
    lastSaveRef.current = now;
    savePlaybackPosition(mediaId, {
      time,
      duration: length,
      season: selectedSeason,
      episode: selectedEpisode,
    });
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!isTranscoding && Number.isFinite(video.duration)) setDuration(video.duration);
    const key = `${mediaId}:${selectedSeason}:${selectedEpisode}`;
    if (resumedKeyRef.current === key) return;
    resumedKeyRef.current = key;
    const saved = playbackPositions[mediaId];
    if (
      !saved ||
      saved.season !== selectedSeason ||
      saved.episode !== selectedEpisode ||
      saved.time < 5 ||
      saved.time >= saved.duration * 0.95
    )
      return;
    if (isTranscoding) {
      setTranscodeStart(saved.time);
    } else if (Number.isFinite(video.duration) && saved.time < video.duration) {
      video.currentTime = saved.time;
    }
    setCurrentTime(saved.time);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime((isTranscoding ? transcodeStart : 0) + video.currentTime);
    if (!isTranscoding && Number.isFinite(video.duration)) setDuration(video.duration);
    if (video.currentTime > 0) savePosition();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (isTranscoding) setScrubTime(time);
    else seekTo(time);
  };

  const commitScrub = () => {
    if (scrubTime !== null) {
      seekTo(scrubTime);
      setScrubTime(null);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value);
    const video = videoRef.current;
    if (video) {
      video.volume = v;
      video.muted = v === 0;
      setVolume(v);
      setIsMuted(v === 0);
    }
  };

  const toggleFullscreen = () => {
    const container = containerRef.current;
    if (!container) return;

    if (!document.fullscreenElement) {
      container.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Keyboard shortcuts use the current playback state.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input, select, textarea, button, [contenteditable]')
      )
        return;
      if (e.key === 'Escape') {
        if (showEpisodesDrawer) setShowEpisodesDrawer(false);
        else if (showExtensionsMenu) setShowExtensionsMenu(false);
        else if (showSubtitlesMenu) setShowSubtitlesMenu(false);
        else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipTime(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipTime(10);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const formatSeconds = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const currentProvider = enabledExtensions.find((p) => p.id === selectedProviderId);
  const currentEpDetail = useMemo(() => {
    if (!detail || detail.type !== 'tv') return null;
    return detail.episodes?.find((e) => e.num === selectedEpisode) || null;
  }, [detail, selectedEpisode]);

  const episodesList = useMemo(() => {
    return detail?.episodes || [];
  }, [detail]);

  if (!isLoadingDetail && !detail) {
    return <WatchLoadingScreen unavailable onBack={() => router.back()} />;
  }

  if (isLoadingDetail || !detail) {
    return <WatchLoadingScreen onBack={() => router.back()} />;
  }

  if (isAutoScanning) {
    return (
      <WatchLoadingScreen
        title={detail.title}
        stage="sources"
        progress={scanProgress}
        onBack={() => router.back()}
      />
    );
  }

  return (
    <div
      className={`watch-page-container ${!showControls && isPlaying ? 'hide-cursor' : ''}`}
      ref={containerRef}
      onMouseMove={triggerActivity}
      onClick={triggerActivity}
    >
      {/* 1. Video Canvas */}
      <div className="watch-video-surface" onClick={togglePlay}>
        {isResolvingStream ? (
          <WatchLoadingScreen title={detail.title} stage="sources" onBack={() => router.back()} />
        ) : selectedSource ? (
          selectedSource.container === 'iframe' ? (
            <iframe
              src={selectedSource.url}
              title={`${detail.title} Player`}
              className="watch-iframe-player"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <>
              <video
                ref={attachVideoEl}
                playsInline
                preload="auto"
                className="watch-native-video"
                onCanPlay={() => setIsPreBuffering(false)}
                onWaiting={() => setIsPreBuffering(true)}
                onError={() => {
                  setPlaybackError(true);
                  setIsPreBuffering(false);
                }}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => {
                  setIsPlaying(false);
                  savePosition(true);
                  if (
                    profile.autoplayNext &&
                    detail.type === 'tv' &&
                    selectedEpisode < episodesList.length
                  ) {
                    setSelectedEpisode(selectedEpisode + 1);
                  }
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
              >
                {selectedSource.subtitles?.map((sub, idx) => (
                  <track
                    key={idx}
                    kind="subtitles"
                    src={sub.url}
                    srcLang={sub.lang}
                    label={sub.label}
                    default={selectedSubLang === sub.lang}
                  />
                ))}
              </video>
              {playbackError ? (
                <div
                  className="watch-playback-error"
                  role="alert"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div>
                    <h2>Playback unavailable</h2>
                    <p>
                      {isTranscoding
                        ? 'Conversion could not start. Make sure FFmpeg is installed on the server and the source is still available.'
                        : 'This source could not be played in your browser. Try converting it to a browser-compatible format.'}
                    </p>
                    <div className="watch-playback-error-actions">
                      <button
                        type="button"
                        onClick={() => setPlaybackAttempt((attempt) => attempt + 1)}
                      >
                        Retry
                      </button>
                      {!isTranscoding && (
                        <button type="button" onClick={() => setTranscodeRequested(true)}>
                          Transcode for browser
                        </button>
                      )}
                      <button type="button" onClick={copyPlaybackUrl}>
                        {copyStatus === 'copied' ? 'Link copied' : 'Copy link for VLC'}
                      </button>
                    </div>
                    {copyStatus === 'manual' && (
                      <input
                        aria-label="Playback link"
                        readOnly
                        value={new URL(selectedSource.url, window.location.href).href}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                    )}
                  </div>
                </div>
              ) : (
                isPreBuffering && (
                  <WatchLoadingScreen
                    title={detail.title}
                    stage="buffering"
                    onBack={() => router.back()}
                  />
                )
              )}
            </>
          )
        ) : (
          // ── No-source warning banner (slides up from bottom) ────────────────
          <div className="watch-warn-banner" onClick={(e) => e.stopPropagation()}>
            {/* Left: icon column */}
            <div className="wwb-icon-col">
              <svg className="wwb-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2L2 20h20L12 2Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  fill="rgba(255,180,0,0.12)"
                />
                <path d="M12 9v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <circle cx="12" cy="17" r="1" fill="currentColor" />
              </svg>
            </div>

            {/* Centre: text + actions */}
            <div className="wwb-body">
              <p className="wwb-title">No playable stream found</p>
              <p className="wwb-msg">{statusMessage}</p>

              <div className="wwb-actions">
                {/* Try compatible providers */}
                {scanProviders
                  .filter((e) => e.id !== selectedProviderId)
                  .map((alt) => (
                    <button
                      key={alt.id}
                      className="wwb-pill"
                      onClick={() => setSelectedProviderId(alt.id)}
                      type="button"
                    >
                      <PuzzleIcon size={13} />
                      <span>{alt.name}</span>
                    </button>
                  ))}

                <Link href="/providers" className="wwb-pill wwb-pill--outline">
                  <PuzzleIcon size={13} />
                  <span>Get extensions</span>
                </Link>

                <button
                  className="wwb-pill wwb-pill--ghost"
                  onClick={() => router.back()}
                  type="button"
                >
                  <ChevronLeftIcon size={13} />
                  <span>Go back</span>
                </button>
              </div>
            </div>

            {/* Right: dismiss */}
            <button
              className="wwb-dismiss"
              onClick={() => setStatusMessage('')}
              type="button"
              aria-label="Dismiss warning"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        )}
      </div>

      {/* 2. Top Navigation Bar (Prime Video Overlay) */}
      <div
        className={`watch-top-overlay ${showControls ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="watch-top-left">
          {/* Back button */}
          <button
            className="watch-back-btn"
            onClick={() => router.push(`/detail/${detail.id}`)}
            title="Back to Details"
            type="button"
          >
            <ChevronLeftIcon size={22} />
          </button>

          <div className="watch-title-meta">
            <span className="watch-brand-pill">
              <ToggleGoldBadgeIcon size={13} /> Included with Tea+
            </span>
            <div className="watch-title-row">
              <h1 className="watch-main-title">{detail.title}</h1>
              {detail.type === 'tv' && (
                <span className="watch-ep-pill">
                  S{selectedSeason} E{selectedEpisode}
                  {currentEpDetail ? ` : ${currentEpDetail.title}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="watch-top-right">
          {/* Extension Selector Dropdown */}
          <div className="watch-provider-dropdown">
            <button
              className="watch-ctrl-pill"
              onClick={() => {
                setShowExtensionsMenu(!showExtensionsMenu);
                setShowSubtitlesMenu(false);
              }}
              title="Select extension provider"
              type="button"
            >
              <PuzzleIcon size={15} />
              <span className="watch-ctrl-text">
                {currentProvider ? currentProvider.name : 'Select Extension'}
              </span>
              <ChevronDownIcon size={12} />
            </button>

            {showExtensionsMenu && (
              <div className="watch-menu-popover">
                <div className="watch-menu-header">INSTALLED EXTENSIONS</div>
                {enabledExtensions.map((ext) => (
                  <button
                    key={ext.id}
                    className={`watch-menu-item ${selectedProviderId === ext.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedProviderId(ext.id);
                      setShowExtensionsMenu(false);
                    }}
                    type="button"
                  >
                    <div className="watch-menu-item-left">
                      <span className="watch-ext-name">{ext.name}</span>
                      <span className="watch-ext-badge">{ext.type.toUpperCase()}</span>
                    </div>
                    {selectedProviderId === ext.id && (
                      <CheckIcon size={14} className="accent-check" />
                    )}
                  </button>
                ))}
                <div className="watch-menu-divider" />
                <Link href="/providers" className="watch-menu-footer-link">
                  <PuzzleIcon size={14} />
                  <span>Manage Extensions</span>
                </Link>
              </div>
            )}
          </div>

          {/* Subtitles & Audio */}
          {selectedSource?.subtitles && selectedSource.subtitles.length > 0 && (
            <div className="watch-provider-dropdown">
              <button
                className="watch-ctrl-pill"
                onClick={() => {
                  setShowSubtitlesMenu(!showSubtitlesMenu);
                  setShowExtensionsMenu(false);
                }}
                title="Subtitles & Audio"
                type="button"
              >
                <SubtitlesIcon size={16} />
                <span className="watch-ctrl-text">Subtitles</span>
              </button>

              {showSubtitlesMenu && (
                <div className="watch-menu-popover watch-subtitles-popover">
                  <div className="watch-menu-header">
                    SUBTITLES ({selectedSource.subtitles.length})
                  </div>
                  <div className="watch-subtitles-scroll-list">
                    <button
                      className={`watch-menu-item ${selectedSubLang === 'off' ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSubLang('off');
                        setShowSubtitlesMenu(false);
                      }}
                      type="button"
                    >
                      <span className="sub-label-text">Off</span>
                      {selectedSubLang === 'off' && (
                        <CheckIcon size={14} className="accent-check" />
                      )}
                    </button>
                    {selectedSource.subtitles.map((sub, idx) => (
                      <button
                        key={`${sub.lang}-${idx}`}
                        className={`watch-menu-item ${selectedSubLang === sub.lang ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedSubLang(sub.lang);
                          setShowSubtitlesMenu(false);
                        }}
                        type="button"
                        title={sub.label || sub.lang.toUpperCase()}
                      >
                        <span className="sub-label-text">
                          {sub.label || sub.lang.toUpperCase()}
                        </span>
                        {selectedSubLang === sub.lang && (
                          <CheckIcon size={14} className="accent-check" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Episodes Drawer Button (for TV / Anime) */}
          {detail.type === 'tv' && (
            <button
              className={`watch-ctrl-pill ${showEpisodesDrawer ? 'active' : ''}`}
              onClick={() => setShowEpisodesDrawer(!showEpisodesDrawer)}
              title="Episodes"
              type="button"
            >
              <ListIcon size={16} />
              <span className="watch-ctrl-text">Episodes</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Bottom Playback Controls Overlay (Prime Video Web Player) */}
      <div
        className={`watch-bottom-overlay ${showControls ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Timeline Scrubber */}
        <div className="watch-timeline-bar">
          <input
            type="range"
            min={0}
            max={duration || 100}
            value={scrubTime ?? currentTime}
            onChange={handleSeek}
            onPointerUp={commitScrub}
            onKeyUp={commitScrub}
            onBlur={commitScrub}
            aria-label="Seek playback"
            className="watch-timeline-slider"
          />
        </div>

        <div className="watch-bottom-controls-row">
          <div className="watch-controls-left">
            {/* Play / Pause */}
            <button
              className="watch-btn-icon play-pause-btn"
              onClick={togglePlay}
              title={isPlaying ? 'Pause' : 'Play'}
              type="button"
            >
              {isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
            </button>

            {/* Skip 10s Backward */}
            <button
              className="watch-btn-icon"
              onClick={() => skipTime(-10)}
              title="Rewind 10s"
              type="button"
            >
              <Rewind10Icon size={20} />
            </button>

            {/* Skip 10s Forward */}
            <button
              className="watch-btn-icon"
              onClick={() => skipTime(10)}
              title="Fast Forward 10s"
              type="button"
            >
              <Forward10Icon size={20} />
            </button>

            {/* Volume Control */}
            <div className="watch-volume-wrap">
              <button
                className="watch-btn-icon"
                onClick={toggleMute}
                title={isMuted ? 'Unmute' : 'Mute'}
                type="button"
              >
                {isMuted || volume === 0 ? (
                  <VolumeMuteIcon size={20} />
                ) : (
                  <VolumeHighIcon size={20} />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="watch-volume-slider"
              />
            </div>

            {/* Time Stamp */}
            <span className="watch-time-display">
              {formatSeconds(currentTime)} / {formatSeconds(duration)}
            </span>
          </div>

          <div className="watch-controls-right">
            {/* Next Episode Button */}
            {detail.type === 'tv' && selectedEpisode < episodesList.length && (
              <button
                className="watch-next-ep-btn"
                onClick={() => setSelectedEpisode(selectedEpisode + 1)}
                type="button"
              >
                <span>Next Episode</span>
              </button>
            )}

            {/* Fullscreen Button */}
            <button
              className="watch-btn-icon"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              type="button"
            >
              {isFullscreen ? <FullscreenExitIcon size={20} /> : <FullscreenIcon size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* 4. Slide-in Episodes Drawer */}
      {showEpisodesDrawer && (
        <aside className="watch-episodes-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="drawer-header">
            <div>
              <h3 className="drawer-title">Episodes</h3>
              <span className="drawer-subtitle">
                {detail.title} • Season {selectedSeason}
              </span>
            </div>
            <button
              className="drawer-close-btn"
              onClick={() => setShowEpisodesDrawer(false)}
              type="button"
              aria-label="Close Episodes Drawer"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <div className="drawer-episodes-list">
            {episodesList.map((ep) => {
              const isActive = ep.num === selectedEpisode;
              return (
                <div
                  key={ep.num}
                  className={`drawer-ep-card ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedEpisode(ep.num);
                    setShowEpisodesDrawer(false);
                  }}
                >
                  <div className="drawer-ep-thumb-wrap">
                    <img
                      src={ep.stillUrl || detail.backdropUrl}
                      alt={ep.title}
                      className="drawer-ep-thumb"
                    />
                    <div className="drawer-ep-play-overlay">
                      <PlayIcon size={16} />
                    </div>
                  </div>
                  <div className="drawer-ep-info">
                    <div className="drawer-ep-title-row">
                      <span className="drawer-ep-num">Ep {ep.num}</span>
                      <h4 className="drawer-ep-title">{ep.title}</h4>
                    </div>
                    {ep.desc && <p className="drawer-ep-desc">{ep.desc}</p>}
                    {ep.duration && <span className="drawer-ep-dur">{ep.duration}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}
