import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Tiled, diagonal, low-opacity logo watermark — deliberately dense enough that
// cropping any one region out of a screen recording still leaves several marks
// in frame, instead of a single corner mark that is trivial to crop away.
//
// Tile size is in real pixels: a percentage-of-grid-cell approach proved
// unpredictable to scale (CSS grid resolves item percentages against the
// track, not linearly with the number typed). A repeating background-image
// would tie tile size to repeat spacing 1:1, so this uses a real grid to keep
// horizontal and vertical gaps independent.
const TILE_PX = 256;
const COLUMN_GAP_PX = 13;
const ROW_GAP_PX = 38;
const ITEM_COUNT = 60;

// The desktop tile reads as oversized on a phone-width stage — same ratio,
// scaled down.
const MOBILE_BREAKPOINT_PX = 640;
const TILE_PX_MOBILE = 128;
const COLUMN_GAP_PX_MOBILE = 7;
const ROW_GAP_PX_MOBILE = 19;

function useIsMobileViewport(breakpointPx: number): boolean {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth < breakpointPx,
  );
  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpointPx - 1}px)`);
    const handler = () => setIsMobile(mql.matches);
    handler();
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, [breakpointPx]);
  return isMobile;
}

/**
 * Preview-only watermark over the studio stage.
 *
 * The Player's own fullscreen button promotes ITS container to the browser's
 * fullscreen top layer; a sibling overlay would be left behind, since elements
 * outside the fullscreen element cannot paint over it at any z-index. So the
 * mark is portalled into whatever the browser reports as fullscreenElement
 * while one exists.
 */
export default function PreviewWatermark() {
  const [fullscreenTarget, setFullscreenTarget] = useState<Element | null>(null);

  useEffect(() => {
    const handler = () => setFullscreenTarget(document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    document.addEventListener("webkitfullscreenchange", handler);
    return () => {
      document.removeEventListener("fullscreenchange", handler);
      document.removeEventListener("webkitfullscreenchange", handler);
    };
  }, []);

  // Only the fullscreen copy needs to out-rank everything on the page: it has
  // to paint over the Player's own fullscreen UI in the browser's top layer.
  // In normal flow a stacking value that high put the mark over the checkout
  // sheet and every other overlay, tiling the logo across the dialog.
  return fullscreenTarget
    ? createPortal(<Marks zIndex={2147483647} />, fullscreenTarget)
    : <Marks zIndex={30} />;
}

function Marks({ zIndex }: { zIndex: number }) {
  const isMobile = useIsMobileViewport(MOBILE_BREAKPOINT_PX);
  const tilePx = isMobile ? TILE_PX_MOBILE : TILE_PX;
  const columnGap = isMobile ? COLUMN_GAP_PX_MOBILE : COLUMN_GAP_PX;
  const rowGap = isMobile ? ROW_GAP_PX_MOBILE : ROW_GAP_PX;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
        zIndex,
        // Inverts against whatever is underneath rather than painting a fixed
        // white, so the mark stays visible on light AND dark video alike.
        // Opacity belongs on this element, beside mix-blend-mode — putting it
        // on the tiles dilutes the difference maths back toward plain
        // semi-transparent white and washes out on light footage.
        mixBlendMode: "difference",
        opacity: 0.3,
      }}
    >
      <div
        style={{
          position: "absolute",
          // Oversized and centred so the rotated pattern still covers every
          // corner, not just the middle.
          inset: "-50%",
          transform: "rotate(-30deg)",
          display: "grid",
          gridTemplateColumns: `repeat(auto-fill, ${tilePx}px)`,
          columnGap,
          rowGap,
          justifyContent: "center",
          alignContent: "center",
        }}
      >
        {Array.from({ length: ITEM_COUNT }, (_, i) => (
          <img
            key={i}
            src="/logo.png"
            alt=""
            draggable={false}
            style={{
              width: tilePx,
              height: "auto",
              // Flat white silhouette, so the blend maths above gets clean,
              // fully opaque input.
              filter: "brightness(0) invert(1)",
              userSelect: "none",
            }}
          />
        ))}
      </div>
    </div>
  );
}
