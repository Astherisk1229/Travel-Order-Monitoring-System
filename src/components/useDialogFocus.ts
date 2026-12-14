import { RefObject, useEffect } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs, newest last. Only the newest one traps Tab, so a confirm
// dialog opened on top of another dialog or panel works normally.
const openStack: object[] = [];

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

/**
 * Keyboard focus for a modal dialog or panel:
 * - on open, focus moves inside (to `initialSelector`, an [autofocus] element,
 *   or the first focusable element) unless it is already inside;
 * - Tab and Shift+Tab stay inside while it is open;
 * - on close, focus goes back to the element that had it before (usually the
 *   button that opened it), if that element is still on the page.
 */
export function useDialogFocus(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  initialSelector?: string
): void {
  useEffect(() => {
    if (!active) return;
    const token = {};
    openStack.push(token);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const frame = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container || container.contains(document.activeElement)) return;
      const preferred =
        (initialSelector ? container.querySelector<HTMLElement>(initialSelector) : null) ??
        container.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ??
        focusableIn(container)[0] ??
        container;
      if (preferred === container && !container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1');
      }
      preferred.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || openStack[openStack.length - 1] !== token) return;
      const container = containerRef.current;
      if (!container) return;
      const items = focusableIn(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      const inside = current ? container.contains(current) : false;
      if (e.shiftKey && (current === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (current === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);

    return () => {
      cancelAnimationFrame(frame);
      const at = openStack.indexOf(token);
      if (at >= 0) openStack.splice(at, 1);
      document.removeEventListener('keydown', onKey, true);
      // Give React a moment to remove the dialog, then return focus.
      requestAnimationFrame(() => {
        if (previous && previous.isConnected && !previous.hasAttribute('disabled')) {
          previous.focus();
        }
      });
    };
  }, [active, containerRef, initialSelector]);
}
