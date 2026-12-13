import { useState } from "react";

/** Short intro video on the home page: a cover with a play button; it loads and plays only when tapped. */
export default function IntroVideo() {
  const [playing, setPlaying] = useState(false);

  if (playing) {
    return (
      <div className="iv iv-playing">
        <video
          src="/intro.mp4"
          poster="/intro-poster.jpg"
          controls
          autoPlay
          playsInline
          onEnded={() => setPlaying(false)}
        />
        <button type="button" className="iv-close" onClick={() => setPlaying(false)} aria-label="Xir muuqaalka">
          ✕
        </button>
      </div>
    );
  }

  return (
    <button type="button" className="iv" onClick={() => setPlaying(true)}>
      <span className="iv-thumb">
        <img src="/intro-poster.jpg" alt="" width={720} height={720} loading="lazy" />
        <span className="iv-play" aria-hidden>
          <svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
        </span>
      </span>
      <span className="iv-text">
        <span className="iv-tag">▶ 30 ilbiriqsi</span>
        <b>Daawo: sidee wax u shaqeeyaan?</b>
        <span>Koorsooyinka duuban, fasallada tooska ah iyo sida lacagta loo bixiyo.</span>
      </span>
    </button>
  );
}
