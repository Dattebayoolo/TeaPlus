'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback, use } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getFullMediaDetails } from '@/services/tmdb';
import type { FullMediaDetail } from '@/types/media';
import { useWatchlist } from '@/context/WatchlistContext';
import { useProviders } from '@/context/ProviderContext';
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
import { WavyProgressIndicator, ExpressiveShapeIcon } from '@/components/m3/ExpressiveShapes';

declare global {
  interface Window {
    Hls?: any;
  }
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

  const {
    installedProviders,
    resolveProviderStream,
    resolveAllProviders,
  } = useProviders();
  const { updateWatchProgress } = useWatchlist();
  const lastProgressSaveRef = useRef(0);

  // Active enabled extensions from the extensions page
  const enabledExtensions = useMemo(
    () => installedProviders.filter((p) => p.isEnabled),
    [installedProviders]
  );

  const [detail, setDetail] = useState<FullMediaDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(true);
  const [detailError, setDetailError] = useState(false);

  // Player state
  const [selectedSeason, setSelectedSeason] = useState<number>(
    seasonParam ? parseInt(seasonParam, 10) : 1
  );
  const [selectedEpisode, setSelectedEpisode] = useState<number>(
    episodeParam ? parseInt(episodeParam, 10) : 1
  );

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [isResolvingStream, setIsResolvingStream] = useState(true);
  // Auto-scan state: true = initial scan across all providers
  const [isAutoScanning, setIsAutoScanning] = useState(true);
  const [scanStep, setScanStep] = useState<string>('Finding best source...');
  const [scanProgress, setScanProgress] = useState(0); // 0-100
  /** IDs of providers that have already finished (success or fail) during auto-scan */
  const [finishedProviderIds, setFinishedProviderIds] = useState<Set<string>>(new Set());
  const [winnerProviderId, setWinnerProviderId] = useState<string>('');
  const [selectedSource, setSelectedSource] = useState<ProviderVideoSource | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  // Data packets receiving & verification states
  const [packetStatus, setPacketStatus] = useState<
    'idle' | 'testing' | 'receiving' | 'verified' | 'retrying'
  >('idle');
  const [packetBytes, setPacketBytes] = useState<number>(0);
  const [packetRate, setPacketRate] = useState<string>('0 KB/s');

  // Video playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showExtensionsMenu, setShowExtensionsMenu] = useState(false);
  const [showSubtitlesMenu, setShowSubtitlesMenu] = useState(false);
  const [showEpisodesDrawer, setShowEpisodesDrawer] = useState(false);
  const [selectedSubLang, setSelectedSubLang] = useState<string>('off');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Tracks the mounted <video> element as state so the stream-attach effect
  // re-runs once the element actually exists. During auto-scan the video is not
  // in the DOM yet (the loading screen renders instead), so keying the effect on
  // the source alone ran it while videoRef.current was still null and returned
  // early — the stream was never attached, leaving a black player stuck at 0:00.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const attachVideoEl = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    setVideoEl(el);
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
    const isAnimeContent = (detail?.genres ?? []).some(
      (g) => g.toLowerCase() === 'animation'
    );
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
      setStatusMessage('No extensions added. Please install or enable extensions to start watching.');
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
      detail.genres ?? []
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
              `Data packets confirmed (${(packetInfo.bytesReceived / 1024).toFixed(0)} KB)! Starting stream...`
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
                selectedEpisode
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
            `All streams for "${detail.title}" failed data packet test. Please install more extensions.`
          );
          setIsAutoScanning(false);
          setIsResolvingStream(false);
        } else {
          setPacketStatus('idle');
          setScanProgress(100);
          setScanStep('No working source found.');
          setSelectedSource(null);
          setStatusMessage(
            `No working stream found for "${detail.title}". Install more extensions or check your connection.`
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

    if (selectedSource.url.includes('.m3u8')) {
      if (window.Hls && window.Hls.isSupported()) {
        if (hlsRef.current) hlsRef.current.destroy();
        const hls = new window.Hls({ enableWorker: true, lowLatencyMode: true });
        hls.loadSource(selectedSource.url);
        hls.attachMedia(video);
        hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {});
          setIsPlaying(true);
        });
        hlsRef.current = hls;
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = selectedSource.url;
        video.play().catch(() => {});
        setIsPlaying(true);
      }
    } else {
      video.src = selectedSource.url;
      video.play().catch(() => {});
      setIsPlaying(true);
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [selectedSource, videoEl]);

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
  }, [selectedSubLang]);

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

  // 7. Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
  }, [isPlaying, isMuted, showEpisodesDrawer, showExtensionsMenu, showSubtitlesMenu]);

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

  const skipTime = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.currentTime + seconds, video.duration || 0));
    setCurrentTime(video.currentTime);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);

    if (Number.isFinite(video.duration) && video.duration > 0) {
      setDuration(video.duration);
      const percent = Math.min(100, Math.max(0, (video.currentTime / video.duration) * 100));
      const now = Date.now();
      // Persist at a measured interval instead of writing on every timeupdate.
      if (now - lastProgressSaveRef.current >= 15_000 || percent >= 99.5) {
        updateWatchProgress(mediaId, percent);
        lastProgressSaveRef.current = now;
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    const video = videoRef.current;
    if (video) {
      video.currentTime = time;
      setCurrentTime(time);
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

  // Title failed to load (e.g. unknown media id or upstream error) — show a
  // recoverable message instead of an endless loading state.
  if (!isLoadingDetail && !detail) {
    return (
      <div className="gta-loading-screen">
        <div className="gta-ls-art-layer gta-initial-bg" />
        <div className="gta-ls-vignette" />
        <div className="gta-ls-scanlines" />
        <div className="gta-ls-top-bar">
          <button
            className="gta-ls-back-btn"
            onClick={() => router.back()}
            type="button"
            aria-label="Return to menu"
          >
            <span className="gta-key-pill">ESC</span>
            <span className="gta-back-text">RETURN</span>
          </button>
        </div>
        <div className="gta-ls-bottom-right">
          <div className="gta-loading-meta">
            <span className="gta-loading-label">TITLE UNAVAILABLE</span>
            <span className="gta-loading-sub">
              {detailError ? 'COULD NOT LOAD THIS TITLE' : 'NOTHING TO PLAY'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (isLoadingDetail || !detail) {
    return (
      <div className="gta-loading-screen">
        <div className="gta-ls-art-layer gta-initial-bg" />
        <div className="gta-ls-vignette" />
        <div className="gta-ls-scanlines" />

        <div className="gta-ls-top-bar">
          <button
            className="gta-ls-back-btn"
            onClick={() => router.back()}
            type="button"
            aria-label="Return to menu"
          >
            <span className="gta-key-pill">ESC</span>
            <span className="gta-back-text">RETURN</span>
          </button>
          <div className="gta-ls-top-right">
            <div className="gta-wanted-stars">
              <span className="gta-star active">★</span>
              <span className="gta-star active">★</span>
              <span className="gta-star active">★</span>
              <span className="gta-star active">★</span>
              <span className="gta-star active">★</span>
            </div>
            <div className="gta-emblem-badge">
              <span className="gta-emblem-tea">TEA</span>
              <span className="gta-emblem-v">V</span>
              <span className="gta-emblem-sub">ONLINE</span>
            </div>
          </div>
        </div>

        <div className="gta-ls-bottom-right">
          <div className="gta-spinner-wrap">
            <svg className="gta-spinner-svg" viewBox="0 0 44 44">
              <circle
                className="gta-spinner-track"
                cx="22"
                cy="22"
                r="16"
                fill="none"
                stroke="rgba(255, 255, 255, 0.18)"
                strokeWidth="3.5"
              />
              <circle
                className="gta-spinner-blade"
                cx="22"
                cy="22"
                r="16"
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeDasharray="24 76"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="gta-loading-meta">
            <span className="gta-loading-label">INITIALIZING...</span>
            <span className="gta-loading-sub">CONNECTING TO TEA+ NETWORK</span>
          </div>
        </div>
      </div>
    );
  }

  // Material 3 Expressive loading screen while auto-scanning sources
  if (isAutoScanning) {
    const isDone = scanProgress === 100;
    const bgUrl = detail.backdropUrl || detail.posterUrl || '/api/media/media_1791277209569.png';

    return (
      <div className="m3e-loading-screen">
        {/* Cinematic Backdrop */}
        <div
          className="m3e-ls-backdrop"
          style={{ backgroundImage: `url("${bgUrl}")` }}
        />
        <div className="m3e-ls-overlay" />
        <div className="m3e-ls-scanline" />

        {/* Decorative Expressive Shapes for "Krisp" Look */}
        <div className="m3e-ls-shapes" aria-hidden="true">
          <ExpressiveShapeIcon
            variant="cookie7"
            size={400}
            fill="rgba(0, 168, 225, 0.03)"
            className="m3e-ls-shape shape-1"
            spinSlow
          />
          <ExpressiveShapeIcon
            variant="starburst12"
            size={300}
            fill="rgba(255, 255, 255, 0.02)"
            className="m3e-ls-shape shape-2"
          />
          <ExpressiveShapeIcon
            variant="flower"
            size={200}
            fill="rgba(0, 168, 225, 0.04)"
            className="m3e-ls-shape shape-3"
            spinSlow
          />
        </div>

        <div className="m3e-ls-container">
          <div className="m3e-ls-content">
            {/* Left Column: Mission Details & Telemetry */}
            <div className="m3e-ls-left">
              <div className="m3e-ls-header">
                <div className="m3e-ls-brand-wrap">
                  <div className="m3e-brand-pill">
                    <ToggleGoldBadgeIcon size={12} />
                    <span>Tea+ Premium Streaming</span>
                  </div>
                  <h1 className="m3e-ls-title">{detail.title}</h1>
                </div>
                <button
                  className="m3e-ls-close"
                  onClick={() => router.back()}
                  type="button"
                  aria-label="Abort Stream Resolution"
                >
                  <CloseIcon size={20} />
                </button>
              </div>

              <div className="m3e-ls-info-body">
                <div className="m3e-ls-meta-row">
                  {detail.type === 'tv' && (
                    <span className="m3e-meta-chip highlight">
                      S{selectedSeason} E{selectedEpisode}
                    </span>
                  )}
                  {detail.year && <span className="m3e-meta-chip">{detail.year}</span>}
                  {detail.rating && <span className="m3e-meta-chip">{detail.rating}</span>}
                  <span className="m3e-meta-chip">4K UHD</span>
                  <span className="m3e-meta-chip">DOLBY AUDIO</span>
                  {detail.voteAverage && (
                    <span className="m3e-meta-chip highlight">{detail.voteAverage.toFixed(1)} ★</span>
                  )}
                </div>

                <p className="m3e-ls-description">
                  {detail.synopsis ||
                    'Initializing high-bitrate satellite feed for direct cinema playback...'}
                </p>
              </div>

              <div className="m3e-ls-telemetry">
                <div className="m3e-telemetry-glow" />
                <div className="m3e-status-row">
                  <div className="m3e-status-text">
                    <div className="m3e-pulse-ring">
                      <div className="m3e-pulse-dot" />
                    </div>
                    {isDone ? (
                      <span className="m3e-status-ready">VERIFIED • SOURCE READY</span>
                    ) : (
                      <span>FETCHING • {scanStep.toUpperCase()}</span>
                    )}
                  </div>
                  <div className="m3e-status-percent">{scanProgress}%</div>
                </div>

                <div className="m3e-ls-progress">
                  <WavyProgressIndicator
                    progress={scanProgress}
                    active={!isDone}
                  />
                </div>

                <div className="m3e-providers-grid">
                  {scanProviders.map((ext) => {
                    const done = finishedProviderIds.has(ext.id);
                    const winner = winnerProviderId === ext.id;
                    return (
                      <div
                        key={ext.id}
                        className={`m3e-provider-chip ${
                          winner ? 'winner' : done ? 'done' : 'scanning'
                        }`}
                      >
                        <div className="m3e-provider-dot" />
                        <span>{ext.name.toUpperCase()}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Integrated Packet Telemetry */}
                <div className="m3e-ls-packets">
                  <div className="m3e-packet-row">
                    <span className="m3e-packet-label">
                      {packetStatus === 'receiving' && `BUFFERING DATA: ${(packetBytes / 1024).toFixed(0)} KB`}
                      {packetStatus === 'verified' && 'SATELLITE SYNC COMPLETE'}
                      {packetStatus === 'retrying' && 'SIGNAL LOST • RECONNECTING'}
                      {packetStatus === 'idle' && 'WAITING FOR PACKETS'}
                    </span>
                    <span className="m3e-packet-rate">{packetRate}</span>
                  </div>
                  <div className="m3e-packet-visual">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
                      const isFilled = packetBytes >= (i + 1) * 24 * 1024;
                      return (
                        <div
                          key={i}
                          className={`m3e-packet-bit ${
                            packetStatus === 'verified' ? 'verified' : isFilled ? 'active' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Poster Art Display */}
            <div className="m3e-ls-right">
              <div className="m3e-ls-poster-wrap">
                {detail.posterUrl && (
                  <img src={detail.posterUrl} alt={detail.title} className="m3e-poster-img" />
                )}
                <div className="m3e-poster-glare" />
              </div>
            </div>
          </div>
        </div>
      </div>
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
          <div className="watch-loading-overlay">
            <div className="watch-spinner" />
            <p className="watch-status-text">{statusMessage}</p>
          </div>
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
            <video
              ref={attachVideoEl}
              playsInline
              className="watch-native-video"
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => {
                setIsPlaying(false);
                updateWatchProgress(mediaId, 100);
                if (detail.type === 'tv' && selectedEpisode < episodesList.length) {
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
          )
        ) : (
          // ── No-source warning banner (slides up from bottom) ────────────────
          <div className="watch-warn-banner" onClick={(e) => e.stopPropagation()}>
            {/* Left: icon column */}
            <div className="wwb-icon-col">
              <svg className="wwb-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2L2 20h20L12 2Z"
                  stroke="currentColor" strokeWidth="1.8"
                  strokeLinejoin="round" fill="rgba(255,180,0,0.12)"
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
                {scanProviders.filter((e) => e.id !== selectedProviderId).map((alt) => (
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
                    {selectedProviderId === ext.id && <CheckIcon size={14} className="accent-check" />}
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
                      {selectedSubLang === 'off' && <CheckIcon size={14} className="accent-check" />}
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
                        <span className="sub-label-text">{sub.label || sub.lang.toUpperCase()}</span>
                        {selectedSubLang === sub.lang && <CheckIcon size={14} className="accent-check" />}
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
            value={currentTime}
            onChange={handleSeek}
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
                {isMuted || volume === 0 ? <VolumeMuteIcon size={20} /> : <VolumeHighIcon size={20} />}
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
