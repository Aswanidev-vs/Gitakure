import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusablesIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  );
}

/**
 * The modal focus contract: when `isOpen()` turns true, focus the dialog
 * container (tabindex="-1"), keep Tab cycling inside the dialog and restore
 * focus to the trigger when it closes. Escape stays with App's key handler.
 */
export function useDialogFocus(
  container: Ref<HTMLElement | null>,
  isOpen: () => boolean,
  initialFocus?: () => (HTMLElement | SVGElement) | null,
): void {
  let previous: HTMLElement | null = null;
  let listening = false;

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !container.value) return;
    // Capture phase: stop the key before App's shortcut handler can treat Tab
    // as "close the inventory".
    event.preventDefault();
    event.stopImmediatePropagation();
    const items = focusablesIn(container.value);
    if (items.length === 0) {
      container.value.focus({ preventScroll: true });
      return;
    }
    const index = items.indexOf(document.activeElement as HTMLElement);
    const step = event.shiftKey ? -1 : 1;
    const next = index === -1
      ? (event.shiftKey ? items.length - 1 : 0)
      : (index + step + items.length) % items.length;
    items[next]!.focus({ preventScroll: true });
  }

  function attach(): void {
    if (listening) return;
    window.addEventListener('keydown', onKeyDown, true);
    listening = true;
  }

  function detach(): void {
    if (!listening) return;
    window.removeEventListener('keydown', onKeyDown, true);
    listening = false;
  }

  watch(isOpen, async (open) => {
    if (open) {
      previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      await nextTick();
      const root = container.value;
      if (!root) return;
      attach();
      (initialFocus?.() ?? root).focus({ preventScroll: true });
    } else {
      detach();
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
      previous = null;
    }
  });

  onBeforeUnmount(detach);
}
