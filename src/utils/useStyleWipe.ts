import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';

const WIPE_MS = 360;
const EASING = 'cubic-bezier(0.65, 0, 0.35, 1)';

/**
 * Left-to-right wipe between two render styles.
 *
 * Just before the main canvas is repainted in the new style, its old pixels are
 * copied to an overlay canvas. A clipping wrapper then slides right while the
 * canvas inside slides left by the same amount, so the old image stays put and
 * is revealed away. Only CSS transforms animate: the browser's compositor does
 * the work and nothing is redrawn per frame.
 *
 * Expected markup:  overlay > [ clip > canvas, edge ]
 */
export function useStyleWipe(
  mainRef: RefObject<HTMLCanvasElement | null>,
  overlayRef: RefObject<HTMLDivElement | null>,
  key: string
) {
  const previousKey = useRef(key);
  const animations = useRef<Animation[]>([]);

  // Layout effect: runs before the passive effect that repaints the main canvas.
  useLayoutEffect(() => {
    if (previousKey.current === key) return;
    previousKey.current = key;

    const main = mainRef.current;
    const overlay = overlayRef.current;
    const clip = overlay?.children[0] as HTMLElement | undefined;
    const edge = overlay?.children[1] as HTMLElement | undefined;
    const copy = clip?.firstElementChild as HTMLCanvasElement | null | undefined;
    if (!main || !overlay || !clip || !edge || !copy || !main.width || !main.height) return;
    if (typeof copy.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    // What is on screen now = main canvas, plus whatever is left of a wipe in progress.
    const snapshot = document.createElement('canvas');
    snapshot.width = main.width;
    snapshot.height = main.height;
    const snapCtx = snapshot.getContext('2d');
    const ctx = copy.getContext('2d');
    if (!snapCtx || !ctx) return;
    snapCtx.drawImage(main, 0, 0);
    if (overlay.style.display === 'block' && copy.width === main.width && copy.height === main.height) {
      const bounds = overlay.getBoundingClientRect();
      const progress = (clip.getBoundingClientRect().left - bounds.left) / (bounds.width || 1);
      const x = Math.max(0, Math.round(progress * main.width));
      if (x < main.width) {
        snapCtx.drawImage(copy, x, 0, main.width - x, main.height, x, 0, main.width - x, main.height);
      }
    }

    animations.current.forEach((a) => a.cancel());
    copy.width = main.width;
    copy.height = main.height;
    ctx.drawImage(snapshot, 0, 0);
    overlay.style.display = 'block';

    const options: KeyframeAnimationOptions = { duration: WIPE_MS, easing: EASING, fill: 'forwards' };
    const slideRight = [{ transform: 'translateX(0%)' }, { transform: 'translateX(100%)' }];
    const slideLeft = [{ transform: 'translateX(0%)' }, { transform: 'translateX(-100%)' }];
    animations.current = [
      clip.animate(slideRight, options),
      copy.animate(slideLeft, options),
      edge.animate(slideRight, options),
    ];
    animations.current[0].onfinish = () => {
      overlay.style.display = 'none';
    };
  }, [key, mainRef, overlayRef]);

  useEffect(() => () => animations.current.forEach((a) => a.cancel()), []);
}
