import { useEffect } from "react";

type SavedBodyStyles = {
  bodyOverflow: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyTouchAction: string;
  htmlOverflow: string;
  htmlTouchAction: string;
};

let activeLocks = 0;
let savedStyles: SavedBodyStyles | null = null;
let savedScrollY = 0;

function lockBackgroundScroll() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  if (activeLocks === 0) {
    const body = document.body;
    const html = document.documentElement;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    savedStyles = {
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyTouchAction: body.style.touchAction,
      htmlOverflow: html.style.overflow,
      htmlTouchAction: html.style.touchAction,
    };

    html.style.overflow = "hidden";
    html.style.touchAction = "none";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.touchAction = "none";
  }

  activeLocks += 1;
}

function unlockBackgroundScroll() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  activeLocks = Math.max(0, activeLocks - 1);
  if (activeLocks > 0 || !savedStyles) return;

  const body = document.body;
  const html = document.documentElement;
  body.style.overflow = savedStyles.bodyOverflow;
  body.style.position = savedStyles.bodyPosition;
  body.style.top = savedStyles.bodyTop;
  body.style.left = savedStyles.bodyLeft;
  body.style.right = savedStyles.bodyRight;
  body.style.width = savedStyles.bodyWidth;
  body.style.touchAction = savedStyles.bodyTouchAction;
  html.style.overflow = savedStyles.htmlOverflow;
  html.style.touchAction = savedStyles.htmlTouchAction;
  savedStyles = null;
  window.scrollTo(0, savedScrollY);
}

/**
 * Locks background scrolling only while `isOpen` is true, restoring the
 * previous inline styles and scroll position on close or unmount.
 */
export function useBodyScrollLock(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    lockBackgroundScroll();
    return () => {
      unlockBackgroundScroll();
    };
  }, [isOpen]);
}
