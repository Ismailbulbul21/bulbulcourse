import { useEffect, useRef, useState } from "react";

const WATCHED_KEY = "intro-video-watched";

function watchedBefore(): boolean {
  try {
    return localStorage.getItem(WATCHED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Floating "▶ Daawo 30s" button in the bottom corner. Tapping it opens the intro video
 * in a pop-up player with sound. Once someone has watched it, the button stays hidden
 * on that device.
 */
export default function IntroVideo() {
  const [hidden, setHidden] = useState(watchedBefore);
  const [open, setOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  function markWatched() {
    try {
      localStorage.setItem(WATCHED_KEY, "1");
    } catch {
      /* private mode: just hide for this visit */
    }
  }

  function close() {
    const v = videoRef.current;
    // Count it as watched when they saw most of it.
    if (v && v.duration && v.currentTime >= v.duration * 0.8) {
      markWatched();
      setHidden(true);
    }
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (hidden && !open) return null;

  return (
    <>
      {!open && (
        <button type="button" className="ivf" onClick={() => setOpen(true)} aria-label="Daawo muuqaalka hordhaca, 30 ilbiriqsi">
          <span className="ivf-thumb" aria-hidden>
            <img src="/intro-poster.jpg" alt="" width={96} height={96} />
            <svg viewBox="0 0 24 24">
              <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
            </svg>
          </span>
          <span className="ivf-text">
            <b>Daawo 30s</b>
            <span>Sidee wax u shaqeeyaan?</span>
          </span>
        </button>
      )}
      {open && (
        <div className="ivp" role="dialog" aria-modal="true" aria-label="Muuqaalka hordhaca" onClick={close}>
          <div className="ivp-box" onClick={(e) => e.stopPropagation()}>
            <video
              ref={videoRef}
              src="/intro.mp4"
              poster="/intro-poster.jpg"
              controls
              autoPlay
              playsInline
              onEnded={() => {
                markWatched();
                setHidden(true);
              }}
            />
            <button type="button" className="ivp-close" onClick={close} aria-label="Xir">
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}
