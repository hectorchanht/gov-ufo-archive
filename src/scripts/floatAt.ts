import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';

/**
 * The one way a popup is placed in this site: under its anchor, right edges aligned, flipped or shifted to stay in view.
 * It follows scroll and resize until the returned function is called. The popup's CSS needs `position: absolute; top: 0; left: 0`.
 */
export function floatAt(anchor: HTMLElement, popup: HTMLElement): () => void {
  return autoUpdate(anchor, popup, async () => {
    const { x, y } = await computePosition(anchor, popup, {
      placement: 'bottom-end',
      middleware: [offset(4), flip(), shift({ padding: 8 })],
    });
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
  });
}
