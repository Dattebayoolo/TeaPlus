'use client';

import React from 'react';

export interface ConnectedButtonItem<T extends string = string> {
  value: T;
  label: string;
  badge?: string;
}

export interface ConnectedButtonGroupProps<T extends string = string> {
  items: ConnectedButtonItem<T>[];
  value: T;
  onChange: (val: T) => void;
  ariaLabel: string;
  className?: string;
}

export function ConnectedButtonGroup<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
}: ConnectedButtonGroupProps<T>): React.ReactElement {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`m3e-connected-group${className ? ` ${className}` : ''}`}
    >
      {items.map((item) => {
        const isActive = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            className={`m3e-connected-btn${isActive ? ' is-active' : ''}`}
            onClick={() => onChange(item.value)}
          >
            <span>{item.label}</span>
            {item.badge ? <span className="m3e-connected-badge">{item.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
