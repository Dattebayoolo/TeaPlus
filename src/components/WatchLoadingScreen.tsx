import React, { useEffect, useState } from 'react';
import { ChevronLeftIcon } from '@/components/Icons';
import '@/styles/watch-loading.css';

interface WatchLoadingScreenProps {
  title?: string;
  progress?: number;
  stage?: 'title' | 'sources' | 'buffering';
  unavailable?: boolean;
  onBack: () => void;
}

export function WatchLoadingScreen({
  title,
  progress,
  stage = 'title',
  unavailable = false,
  onBack,
}: WatchLoadingScreenProps) {
  const percent = progress === undefined ? undefined : Math.max(0, Math.min(100, progress));
  const [waitAttempt, setWaitAttempt] = useState(0);
  const [timedOutKey, setTimedOutKey] = useState<string | null>(null);
  const activityKey = `${stage}:${percent ?? 'indeterminate'}:${waitAttempt}`;
  const timedOut = !unavailable && stage !== 'title' && timedOutKey === activityKey;

  useEffect(() => {
    if (unavailable || stage === 'title') return;
    const timer = window.setTimeout(() => setTimedOutKey(activityKey), 10_000);
    return () => window.clearTimeout(timer);
  }, [activityKey, stage, unavailable]);

  const stages = [
    { id: 'title', label: 'Loading title' },
    { id: 'sources', label: 'Checking sources' },
    { id: 'buffering', label: 'Pre-buffering video' },
  ] as const;
  const activeIndex = stages.findIndex((item) => item.id === stage);

  return (
    <main className="watch-preparing" onClick={(event) => event.stopPropagation()}>
      <button className="watch-preparing-back" type="button" onClick={onBack}>
        <ChevronLeftIcon size={18} /> Back
      </button>
      <div className="watch-preparing-content">
        <div className="watch-preparing-brand" aria-label="Tea Plus">
          Tea<span>+</span>
        </div>
        {unavailable ? (
          <>
            <h1>Title unavailable</h1>
            <p>We couldn’t load this title. Go back and try another one.</p>
          </>
        ) : (
          <>
            <h1>{title || 'Opening player'}</h1>
            <p role="status">
              {timedOut ? 'Playback preparation delayed' : `${stages[activeIndex].label}…`}
            </p>
            {timedOut && (
              <div className="watch-preparing-warning" role="alert">
                <strong>
                  {stage === 'sources' ? 'Source not responding' : 'Video buffering stalled'}
                </strong>
                <p>No progress has been reported for 10 seconds.</p>
                <button type="button" onClick={() => setWaitAttempt((attempt) => attempt + 1)}>
                  Keep waiting
                </button>
              </div>
            )}
            {percent === undefined ? (
              <div
                className={`watch-preparing-track is-indeterminate${timedOut ? ' is-warning' : ''}`}
                aria-hidden="true"
              >
                <span />
              </div>
            ) : (
              <div
                className={`watch-preparing-track${timedOut ? ' is-warning' : ''}`}
                role="progressbar"
                aria-label="Preparing playback"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <span style={{ width: `${percent}%` }} />
              </div>
            )}
            <ol className="watch-preparing-stages" aria-label="Playback preparation">
              {stages.map((item, index) => (
                <li
                  key={item.id}
                  className={
                    index < activeIndex ? 'is-done' : index === activeIndex ? 'is-current' : ''
                  }
                  aria-current={index === activeIndex ? 'step' : undefined}
                >
                  <span className="watch-preparing-stage-dot" aria-hidden="true" />
                  {item.label}
                  <small>
                    {index < activeIndex
                      ? 'Done'
                      : index === activeIndex
                        ? 'In progress'
                        : 'Pending'}
                  </small>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </main>
  );
}
