'use client';

import React, { useId, useState } from 'react';

export type ExpressiveShapeVariant =
  | 'cookie7'
  | 'cookie9'
  | 'cookie4'
  | 'clover4'
  | 'starburst12'
  | 'arch'
  | 'flower'
  | 'squircle'
  | 'pill';

interface ShapePathPair {
  viewBoxPath: string;
  objectPath: string;
}

const KAPPA = 0.55228475;

function fmt(value: number, scale: number): string {
  const scaled = value * scale;
  const decimals = scale === 1 ? 2 : 4;
  return Number(scaled.toFixed(decimals)).toString();
}

function pt(x: number, y: number, scale: number): string {
  return `${fmt(x, scale)} ${fmt(y, scale)}`;
}

function buildPolarCurvePath(
  samples: number,
  scale: number,
  radiusAt: (theta: number) => { r: number; dr: number },
): string {
  const step = (Math.PI * 2) / samples;
  const segments: string[] = [];

  for (let i = 0; i < samples; i += 1) {
    const t0 = i * step;
    const t1 = (i + 1) * step;
    const { r: r0, dr: dr0 } = radiusAt(t0);
    const { r: r1, dr: dr1 } = radiusAt(t1);

    const cos0 = Math.cos(t0);
    const sin0 = Math.sin(t0);
    const cos1 = Math.cos(t1);
    const sin1 = Math.sin(t1);

    const x0 = 50 + r0 * cos0;
    const y0 = 50 + r0 * sin0;
    const dx0 = dr0 * cos0 - r0 * sin0;
    const dy0 = dr0 * sin0 + r0 * cos0;

    const x1 = 50 + r1 * cos1;
    const y1 = 50 + r1 * sin1;
    const dx1 = dr1 * cos1 - r1 * sin1;
    const dy1 = dr1 * sin1 + r1 * cos1;

    const cp1x = x0 + (step / 3) * dx0;
    const cp1y = y0 + (step / 3) * dy0;
    const cp2x = x1 - (step / 3) * dx1;
    const cp2y = y1 - (step / 3) * dy1;

    if (i === 0) {
      segments.push(`M ${pt(x0, y0, scale)}`);
    }
    segments.push(
      `C ${pt(cp1x, cp1y, scale)} ${pt(cp2x, cp2y, scale)} ${pt(x1, y1, scale)}`,
    );
  }

  segments.push('Z');
  return segments.join(' ');
}

function buildStarburstPath(points: number, rOuter: number, rInner: number, scale: number): string {
  const totalVertices = points * 2;
  const vertices: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < totalVertices; i += 1) {
    const angle = (i * Math.PI * 2) / totalVertices - Math.PI / 2;
    const radius = i % 2 === 0 ? rOuter : rInner;
    vertices.push({
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
    });
  }

  const pull = 0.72;
  const segments: string[] = [];

  for (let i = 0; i < totalVertices; i += 1) {
    const prev = vertices[(i - 1 + totalVertices) % totalVertices];
    const curr = vertices[i];
    const next = vertices[(i + 1) % totalVertices];

    const startX = (prev.x + curr.x) / 2;
    const startY = (prev.y + curr.y) / 2;
    const endX = (curr.x + next.x) / 2;
    const endY = (curr.y + next.y) / 2;

    const cp1x = startX + pull * (curr.x - startX);
    const cp1y = startY + pull * (curr.y - startY);
    const cp2x = endX + pull * (curr.x - endX);
    const cp2y = endY + pull * (curr.y - endY);

    if (i === 0) {
      segments.push(`M ${pt(startX, startY, scale)}`);
    }
    segments.push(
      `C ${pt(cp1x, cp1y, scale)} ${pt(cp2x, cp2y, scale)} ${pt(endX, endY, scale)}`,
    );
  }

  segments.push('Z');
  return segments.join(' ');
}

function buildFlowerPath(petals: number, rValley: number, rControl: number, scale: number): string {
  const step = (Math.PI * 2) / petals;
  const segments: string[] = [];

  for (let i = 0; i < petals; i += 1) {
    const t0 = i * step - Math.PI / 2;
    const t1 = (i + 1) * step - Math.PI / 2;

    const x0 = 50 + rValley * Math.cos(t0);
    const y0 = 50 + rValley * Math.sin(t0);
    const x1 = 50 + rValley * Math.cos(t1);
    const y1 = 50 + rValley * Math.sin(t1);

    const cp1x = 50 + rControl * Math.cos(t0 + step * 0.24);
    const cp1y = 50 + rControl * Math.sin(t0 + step * 0.24);
    const cp2x = 50 + rControl * Math.cos(t1 - step * 0.24);
    const cp2y = 50 + rControl * Math.sin(t1 - step * 0.24);

    if (i === 0) {
      segments.push(`M ${pt(x0, y0, scale)}`);
    }
    segments.push(
      `C ${pt(cp1x, cp1y, scale)} ${pt(cp2x, cp2y, scale)} ${pt(x1, y1, scale)}`,
    );
  }

  segments.push('Z');
  return segments.join(' ');
}

function buildArchPath(scale: number): string {
  const topR = 45;
  const topC = topR * KAPPA;
  const botR = 16;
  const botC = botR * KAPPA;

  return [
    `M ${pt(5, 50, scale)}`,
    `C ${pt(5, 50 - topC, scale)} ${pt(50 - topC, 5, scale)} ${pt(50, 5, scale)}`,
    `C ${pt(50 + topC, 5, scale)} ${pt(95, 50 - topC, scale)} ${pt(95, 50, scale)}`,
    `L ${pt(95, 95 - botR, scale)}`,
    `C ${pt(95, 95 - botR + botC, scale)} ${pt(95 - botR + botC, 95, scale)} ${pt(95 - botR, 95, scale)}`,
    `L ${pt(5 + botR, 95, scale)}`,
    `C ${pt(5 + botR - botC, 95, scale)} ${pt(5, 95 - botR + botC, scale)} ${pt(5, 95 - botR, scale)}`,
    'Z',
  ].join(' ');
}

function buildSquirclePath(scale: number): string {
  return [
    `M ${pt(50, 4, scale)}`,
    `C ${pt(87, 4, scale)} ${pt(96, 13, scale)} ${pt(96, 50, scale)}`,
    `C ${pt(96, 87, scale)} ${pt(87, 96, scale)} ${pt(50, 96, scale)}`,
    `C ${pt(13, 96, scale)} ${pt(4, 87, scale)} ${pt(4, 50, scale)}`,
    `C ${pt(4, 13, scale)} ${pt(13, 4, scale)} ${pt(50, 4, scale)}`,
    'Z',
  ].join(' ');
}

function buildPillPath(scale: number): string {
  const r = 30;
  const c = r * KAPPA;

  return [
    `M ${pt(34, 20, scale)}`,
    `L ${pt(66, 20, scale)}`,
    `C ${pt(66 + c, 20, scale)} ${pt(96, 50 - c, scale)} ${pt(96, 50, scale)}`,
    `C ${pt(96, 50 + c, scale)} ${pt(66 + c, 80, scale)} ${pt(66, 80, scale)}`,
    `L ${pt(34, 80, scale)}`,
    `C ${pt(34 - c, 80, scale)} ${pt(4, 50 + c, scale)} ${pt(4, 50, scale)}`,
    `C ${pt(4, 50 - c, scale)} ${pt(34 - c, 20, scale)} ${pt(34, 20, scale)}`,
    'Z',
  ].join(' ');
}

function createVariantPath(variant: ExpressiveShapeVariant, scale: number): string {
  switch (variant) {
    case 'cookie7':
      return buildPolarCurvePath(28, scale, (theta) => ({
        r: 44 + 4.8 * Math.cos(7 * theta),
        dr: -33.6 * Math.sin(7 * theta),
      }));
    case 'cookie9':
      return buildPolarCurvePath(36, scale, (theta) => ({
        r: 44.5 + 4.2 * Math.cos(9 * theta),
        dr: -37.8 * Math.sin(9 * theta),
      }));
    case 'cookie4':
      return buildPolarCurvePath(32, scale, (theta) => ({
        r: 48 + 9.5 * Math.cos(4 * (theta - Math.PI / 4)),
        dr: -38 * Math.sin(4 * (theta - Math.PI / 4)),
      }));
    case 'clover4':
      return buildPolarCurvePath(32, scale, (theta) => ({
        r: 43 + 14 * Math.cos(4 * (theta - Math.PI / 4)),
        dr: -56 * Math.sin(4 * (theta - Math.PI / 4)),
      }));
    case 'starburst12':
      return buildStarburstPath(12, 49.5, 34.5, scale);
    case 'flower':
      return buildFlowerPath(8, 31.5, 56.5, scale);
    case 'arch':
      return buildArchPath(scale);
    case 'squircle':
      return buildSquirclePath(scale);
    case 'pill':
      return buildPillPath(scale);
  }
}

const SHAPE_PATHS: Record<ExpressiveShapeVariant, ShapePathPair> = {
  cookie7: {
    viewBoxPath: createVariantPath('cookie7', 1),
    objectPath: createVariantPath('cookie7', 0.01),
  },
  cookie9: {
    viewBoxPath: createVariantPath('cookie9', 1),
    objectPath: createVariantPath('cookie9', 0.01),
  },
  cookie4: {
    viewBoxPath: createVariantPath('cookie4', 1),
    objectPath: createVariantPath('cookie4', 0.01),
  },
  clover4: {
    viewBoxPath: createVariantPath('clover4', 1),
    objectPath: createVariantPath('clover4', 0.01),
  },
  starburst12: {
    viewBoxPath: createVariantPath('starburst12', 1),
    objectPath: createVariantPath('starburst12', 0.01),
  },
  arch: {
    viewBoxPath: createVariantPath('arch', 1),
    objectPath: createVariantPath('arch', 0.01),
  },
  flower: {
    viewBoxPath: createVariantPath('flower', 1),
    objectPath: createVariantPath('flower', 0.01),
  },
  squircle: {
    viewBoxPath: createVariantPath('squircle', 1),
    objectPath: createVariantPath('squircle', 0.01),
  },
  pill: {
    viewBoxPath: createVariantPath('pill', 1),
    objectPath: createVariantPath('pill', 0.01),
  },
};

export interface ExpressiveShapeIconProps {
  variant: ExpressiveShapeVariant;
  size?: number;
  className?: string;
  fill?: string;
  stroke?: string;
  children?: React.ReactNode;
  spinSlow?: boolean;
}

export const ExpressiveShapeIcon: React.FC<ExpressiveShapeIconProps> = ({
  variant,
  size = 44,
  className = '',
  fill = 'currentColor',
  stroke = 'none',
  children,
  spinSlow = false,
}) => {
  const path = SHAPE_PATHS[variant].viewBoxPath;
  const hasStroke = stroke !== 'none' && stroke.trim().length > 0;

  return (
    <span
      className={`m3e-shape-icon${className ? ` ${className}` : ''}`}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={spinSlow ? 'm3e-spin-slow' : undefined}
        style={{
          position: 'absolute',
          inset: 0,
          display: 'block',
        }}
      >
        <path
          d={path}
          fill={fill}
          stroke={hasStroke ? stroke : undefined}
          strokeWidth={hasStroke ? 2.5 : undefined}
          strokeLinejoin="round"
        />
      </svg>
      {children !== undefined && children !== null ? (
        <span
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {children}
        </span>
      ) : null}
    </span>
  );
};

export interface ExpressiveClippedFrameProps {
  variant: ExpressiveShapeVariant;
  hoverVariant?: ExpressiveShapeVariant;
  className?: string;
  children: React.ReactNode;
}

export const ExpressiveClippedFrame: React.FC<ExpressiveClippedFrameProps> = ({
  variant,
  hoverVariant,
  className = '',
  children,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const baseClipId = `m3e-clip-${safeId}-base`;
  const hoverClipId = `m3e-clip-${safeId}-hover`;

  const [isActive, setIsActive] = useState(false);

  const canMorph = Boolean(hoverVariant && hoverVariant !== variant);
  const activeClipId = canMorph && isActive ? hoverClipId : baseClipId;

  return (
    <div
      className={`m3e-shape-frame${canMorph && isActive ? ' is-morphed' : ''}${className ? ` ${className}` : ''}`}
      onMouseEnter={canMorph ? () => setIsActive(true) : undefined}
      onMouseLeave={canMorph ? () => setIsActive(false) : undefined}
      onFocus={canMorph ? () => setIsActive(true) : undefined}
      onBlur={canMorph ? () => setIsActive(false) : undefined}
      style={{
        position: 'relative',
        clipPath: `url(#${activeClipId})`,
        WebkitClipPath: `url(#${activeClipId})`,
      }}
    >
      {children}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        focusable="false"
        style={{
          position: 'absolute',
          width: 0,
          height: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        <defs>
          <clipPath id={baseClipId} clipPathUnits="objectBoundingBox">
            <path d={SHAPE_PATHS[variant].objectPath} />
          </clipPath>
          {hoverVariant && hoverVariant !== variant ? (
            <clipPath id={hoverClipId} clipPathUnits="objectBoundingBox">
              <path d={SHAPE_PATHS[hoverVariant].objectPath} />
            </clipPath>
          ) : null}
        </defs>
      </svg>
    </div>
  );
};

export interface WavyProgressIndicatorProps {
  progress: number;
  label?: string;
  active?: boolean;
  className?: string;
}

export const WavyProgressIndicator: React.FC<WavyProgressIndicatorProps> = ({
  progress,
  label,
  active = true,
  className = '',
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const wavePatternId = `m3e-wave-pat-${safeId}`;
  const waveGradId = `m3e-wave-grad-${safeId}`;
  const dotGlowId = `m3e-wave-glow-${safeId}`;

  const clamped = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;
  const rounded = Math.round(clamped);

  return (
    <div
      role="progressbar"
      aria-valuenow={rounded}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
      className={`m3e-wavy-progress${className ? ` ${className}` : ''}`}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <svg
        width="100%"
        height="16"
        aria-hidden="true"
        focusable="false"
        style={{
          display: 'block',
          overflow: 'visible',
        }}
      >
        <defs>
          <linearGradient id={waveGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent, #00a8e1)" />
            <stop offset="100%" stopColor="var(--accent-hover, #1ab8f2)" />
          </linearGradient>

          <radialGradient id={dotGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent-hover, #1ab8f2)" stopOpacity="0.65" />
            <stop offset="100%" stopColor="var(--accent, #00a8e1)" stopOpacity="0" />
          </radialGradient>

          <pattern
            id={wavePatternId}
            width="24"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            {active ? (
              <animateTransform
                attributeName="patternTransform"
                type="translate"
                from="0 0"
                to="24 0"
                dur="1.6s"
                repeatCount="indefinite"
              />
            ) : null}
            <path
              d="M 0 8 C 4 2.5, 8 2.5, 12 8 C 16 13.5, 20 13.5, 24 8"
              fill="none"
              stroke={`url(#${waveGradId})`}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </pattern>
        </defs>

        {/* Flat trailing track */}
        <line
          x1={`${clamped}%`}
          y1="8"
          x2="100%"
          y2="8"
          stroke="rgba(255, 255, 255, 0.22)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Animated sinusoidal active wave segment */}
        {clamped > 0 ? (
          <svg x="0" y="0" width={`${clamped}%`} height="16" style={{ overflow: 'hidden' }}>
            <rect x="0" y="0" width="100%" height="16" fill={`url(#${wavePatternId})`} />
          </svg>
        ) : null}

        {/* Glowing endpoint indicator */}
        <g>
          <circle
            cx={`${clamped}%`}
            cy="8"
            r="7"
            fill={`url(#${dotGlowId})`}
          />
          <circle
            cx={`${clamped}%`}
            cy="8"
            r="3.25"
            fill="#ffffff"
            stroke="var(--accent, #00a8e1)"
            strokeWidth="2"
          />
        </g>
      </svg>
    </div>
  );
};
