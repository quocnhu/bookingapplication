"use client";

import { useEffect } from "react";

/**
 * Deterrence for the public site: disable the browser context menu and drag
 * on images. This cannot stop a determined visitor (the browser already has
 * the bytes), but it stops casual "right click → save image" / drag-to-desktop.
 */
export default function PublicImageGuard() {
  useEffect(() => {
    const isImage = (target: EventTarget | null) =>
      target instanceof HTMLImageElement ||
      (target instanceof Element && Boolean(target.closest("img")));

    const blockContext = (event: MouseEvent) => {
      if (isImage(event.target)) event.preventDefault();
    };
    const blockDrag = (event: DragEvent) => {
      if (isImage(event.target)) event.preventDefault();
    };

    document.addEventListener("contextmenu", blockContext);
    document.addEventListener("dragstart", blockDrag);
    return () => {
      document.removeEventListener("contextmenu", blockContext);
      document.removeEventListener("dragstart", blockDrag);
    };
  }, []);

  return null;
}
