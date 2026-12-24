'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDownIcon, PlayIcon } from '@/components/Icons';

export interface SplitButtonOption {
  id: string;
  label: string;
  description?: string;
  href?: string;
  onClick?: () => void;
  badge?: string;
}

export interface ExpressiveSplitButtonProps {
  primaryLabel: string;
  primaryHref?: string;
  onPrimaryClick?: () => void;
  options: SplitButtonOption[];
  ariaLabel?: string;
  className?: string;
}

export const ExpressiveSplitButton: React.FC<ExpressiveSplitButtonProps> = ({
  primaryLabel,
  primaryHref,
  onPrimaryClick,
  options,
  ariaLabel,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
        toggleRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' && options.length > 0) {
      event.preventDefault();
      setIsOpen(true);
      requestAnimationFrame(() => {
        const firstItem = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
        firstItem?.focus();
      });
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!items || items.length === 0) return;

    event.preventDefault();
    const list = Array.from(items);
    const currentIndex = list.indexOf(document.activeElement as HTMLElement);

    let nextIndex = 0;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex >= 0 ? (currentIndex + 1) % list.length : 0;
    } else if (event.key === 'ArrowUp') {
      nextIndex =
        currentIndex >= 0 ? (currentIndex - 1 + list.length) % list.length : list.length - 1;
    } else if (event.key === 'End') {
      nextIndex = list.length - 1;
    }

    list[nextIndex]?.focus();
  };

  const closeMenu = () => setIsOpen(false);

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel ?? primaryLabel}
      className={`m3e-split-btn${isOpen ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'stretch' }}
    >
      {primaryHref ? (
        <Link href={primaryHref} onClick={onPrimaryClick} className="m3e-split-primary">
          <PlayIcon size={18} />
          <span>{primaryLabel}</span>
        </Link>
      ) : (
        <button type="button" onClick={onPrimaryClick} className="m3e-split-primary">
          <PlayIcon size={18} />
          <span>{primaryLabel}</span>
        </button>
      )}

      <button
        ref={toggleRef}
        type="button"
        className={`m3e-split-toggle${isOpen ? ' is-open' : ''}`}
        aria-label={ariaLabel ? `${ariaLabel} options` : `${primaryLabel} options`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        disabled={options.length === 0}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleToggleKeyDown}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'transform 0.36s cubic-bezier(0.34, 1.56, 0.64, 1)',
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        >
          <ChevronDownIcon size={15} />
        </span>
      </button>

      {isOpen && options.length > 0 ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={ariaLabel ? `${ariaLabel} menu` : `${primaryLabel} options`}
          className="m3e-split-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {options.map((option) => {
            const content = (
              <>
                <span className="m3e-split-menu-text">
                  <span className="m3e-split-menu-title">{option.label}</span>
                  {option.description ? (
                    <span className="m3e-split-menu-desc">{option.description}</span>
                  ) : null}
                </span>
                {option.badge ? <span className="m3e-split-menu-badge">{option.badge}</span> : null}
              </>
            );

            if (option.href) {
              return (
                <Link
                  key={option.id}
                  href={option.href}
                  role="menuitem"
                  className="m3e-split-menu-item"
                  onClick={() => {
                    closeMenu();
                    option.onClick?.();
                  }}
                >
                  {content}
                </Link>
              );
            }

            return (
              <button
                key={option.id}
                type="button"
                role="menuitem"
                className="m3e-split-menu-item"
                onClick={() => {
                  closeMenu();
                  option.onClick?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
