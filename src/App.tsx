/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { LeviathanGymEngine } from './gym/LeviathanGymEngine.js';

interface HudSnapshot {
  appMode: string;
  leviathanState: string;
  speed: number;
  fps: number;
  prompt: string;
  subPrompt: string;
  canMount: boolean;
  muted: boolean;
  pointerLocked: boolean;
  sandSubmersion: number;
  driftStepActive?: boolean;
  seismicSignature?: number;
  apexStanceFactor?: number;
}

const INITIAL_HUD: HudSnapshot = {
  appMode: 'title',
  leviathanState: 'DORMANT',
  speed: 0,
  fps: 60,
  prompt: '[E] Plant Pulse Stake',
  subPrompt: 'WASD Move · Shift Sprint · C Drift-Step · Space Jump · Mouse Look',
  canMount: false,
  muted: false,
  pointerLocked: false,
  sandSubmersion: 0,
  driftStepActive: false,
  seismicSignature: 0,
  apexStanceFactor: 0,
};

const SEISMIC_SAMPLES = 36;

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LeviathanGymEngine | null>(null);

  // Direct DOM refs for numeric speed, FPS, sand-submersion veil, and hairline seismic waveform (zero React churn)
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const pauseSpeedRef = useRef<HTMLDivElement | null>(null);
  const sandVeilRef = useRef<HTMLDivElement | null>(null);
  const seismicLineRef = useRef<SVGPolylineElement | null>(null);
  const seismicRingRef = useRef<Float32Array>(new Float32Array(SEISMIC_SAMPLES));
  const seismicHeadRef = useRef<number>(0);
  const seismicPhaseRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const lastDiscreteKeyRef = useRef<string>('');

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new LeviathanGymEngine({
      container,
      autostart,
      onHudUpdate: (snap: HudSnapshot) => {
        if (speedRef.current) speedRef.current.textContent = String(snap.speed);
        if (fpsRef.current) fpsRef.current.textContent = String(snap.fps);
        if (pauseSpeedRef.current) pauseSpeedRef.current.textContent = `${snap.speed} m/s`;
        if (sandVeilRef.current) {
          const veilOp = Math.min(0.82, (snap.sandSubmersion || 0) * 0.85);
          sandVeilRef.current.style.opacity = veilOp.toFixed(3);
        }

        // Update minimalist Seismic Signature hairline SVG directly (zero React re-renders)
        if (seismicLineRef.current) {
          const sig = Math.max(0, Math.min(1, snap.seismicSignature || 0));
          seismicPhaseRef.current += 0.58 + sig * 0.72;
          const ring = seismicRingRef.current;
          const wave =
            sig < 0.03
              ? 0
              : Math.sin(seismicPhaseRef.current) * sig * 7.8 +
                Math.sin(seismicPhaseRef.current * 2.37) * sig * 2.4;
          ring[seismicHeadRef.current] = wave;
          seismicHeadRef.current = (seismicHeadRef.current + 1) % SEISMIC_SAMPLES;

          let pts = '';
          const head = seismicHeadRef.current;
          for (let i = 0; i < SEISMIC_SAMPLES; i++) {
            const idx = (head + i) % SEISMIC_SAMPLES;
            const x = (i / (SEISMIC_SAMPLES - 1)) * 180;
            const y = 10 - ring[idx];
            pts += `${x.toFixed(1)},${y.toFixed(1)} `;
          }
          seismicLineRef.current.setAttribute('points', pts.trim());
          seismicLineRef.current.setAttribute(
            'stroke',
            snap.driftStepActive ? '#c9b492' : sig > 0.45 ? '#f5b95e' : '#e29d44'
          );
        }

        const apexOn = (snap.apexStanceFactor || 0) > 0.35;
        const key = `${snap.appMode}|${snap.leviathanState}|${snap.canMount}|${snap.muted}|${snap.pointerLocked}|${Boolean(snap.driftStepActive)}|${apexOn}|${snap.prompt}|${snap.subPrompt}`;
        if (key !== lastDiscreteKeyRef.current) {
          lastDiscreteKeyRef.current = key;
          setHud(snap);
        }
      },
    });

    engineRef.current = engine;
    engine.init();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const isTitle = hud.appMode === 'title';
  const isPaused = hud.appMode === 'paused';

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL canvas mount — never re-rendered by HUD state changes */}
      <main
        ref={viewportRef}
        className="fixed inset-0 w-full h-full"
        aria-label="Leviathan Gym 3D Viewport"
      />

      {/* Warm Golden Sand-Immersion Edge Veil (opacity driven directly during deep dives) */}
      <div
        ref={sandVeilRef}
        aria-hidden="true"
        className="fixed inset-0 z-[5] pointer-events-none"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse 74% 68% at 50% 46%, rgba(214, 166, 98, 0) 34%, rgba(206, 152, 82, 0.46) 74%, rgba(168, 114, 54, 0.84) 100%)',
        }}
      />

      {/* Title Screen Overlay */}
      {isTitle && (
        <section
          aria-label="Title Screen"
          className="fixed inset-0 z-20 flex flex-col justify-between px-8 py-10 sm:px-14 sm:py-12 pointer-events-none"
          style={{
            background:
              'linear-gradient(95deg, rgba(22, 15, 10, 0.72) 0%, rgba(22, 15, 10, 0.36) 38%, rgba(22, 15, 10, 0) 68%)',
          }}
        >
          <div className="max-w-md mt-[4vh] pointer-events-auto">
            <svg
              className="w-16 h-16 mb-5 block"
              viewBox="0 0 68 68"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="34" cy="34" r="30" stroke="#E29D44" strokeWidth="2" />
              <circle
                cx="34"
                cy="34"
                r="21"
                stroke="#F6EAD7"
                strokeWidth="1.4"
                strokeDasharray="6 4"
              />
              <circle
                cx="34"
                cy="34"
                r="10"
                fill="#2A1C12"
                stroke="#E29D44"
                strokeWidth="1.8"
              />
              <path
                d="M18 52 L34 26 L50 52"
                stroke="#F6EAD7"
                strokeWidth="2"
                strokeLinecap="square"
              />
              <path
                d="M34 6 L34 16 M34 52 L34 62 M6 34 L16 34 M52 34 L62 34"
                stroke="#E29D44"
                strokeWidth="1.6"
              />
            </svg>

            <h1
              className="font-display-erg font-bold tracking-[0.14em] leading-none text-[#fbf2e3]"
              style={{
                fontSize: 'clamp(2.6rem, 4.4vw, 3.8rem)',
                textShadow: '0 3px 18px rgba(14, 9, 5, 0.65)',
              }}
            >
              THE ERG
            </h1>
            <div className="w-28 h-[2px] bg-[#e29d44] my-4" />
            <p
              className="text-xl font-medium tracking-[0.06em] text-[#e9d7bc] mb-7"
              style={{ textShadow: '0 2px 10px rgba(14, 9, 5, 0.65)' }}
            >
              Leviathan Summon, Mount &amp; Ride Gym
            </p>

            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.start();
              }}
              className="inline-flex items-center justify-center min-h-[46px] px-8 py-3 bg-[#d98d30] hover:bg-[#eaa042] text-[#160f0a] border border-[#f4be72] text-lg font-bold tracking-[0.1em] uppercase cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7ca82]"
            >
              Enter The Erg
            </button>
          </div>

          <div
            className="font-mono-erg text-xs tracking-[0.04em] text-[#f6ead7]/85"
            style={{ textShadow: '0 1px 6px rgba(12, 8, 5, 0.85)' }}
          >
            WASD Move · Mouse Look · C Drift-Step · Space Jump / Dive · E Pulse Stake · F ScaleHooks · Q Power-Carve · Shift Surge · P Pause
          </div>
        </section>
      )}

      {/* Active Gameplay HUD */}
      {!isTitle && (
        <div className="fixed inset-0 z-10 pointer-events-none" aria-live="polite">
          {/* Top-Left Minimal Telemetry */}
          <div
            className="fixed top-5 left-6 min-w-[216px] px-4 pt-3.5 pb-3 border border-[#e29d44]/35"
            style={{
              backgroundColor: 'rgba(18, 13, 9, 0.78)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
            }}
          >
            <div className="flex items-baseline justify-between gap-4 pb-2.5 border-b border-[#e29d44]/25">
              <span className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]">
                State
              </span>
              <div className="flex items-baseline gap-2">
                {hud.driftStepActive && hud.leviathanState !== 'RIDING' && (
                  <span
                    data-testid="hud-mode-tag"
                    className="font-mono-erg text-[10px] font-semibold tracking-[0.1em] uppercase text-[#d8c4a4]"
                  >
                    DRIFT-STEP
                  </span>
                )}
                {(hud.apexStanceFactor || 0) > 0.35 && hud.leviathanState === 'RIDING' && (
                  <span
                    data-testid="hud-mode-tag"
                    className="font-mono-erg text-[10px] font-semibold tracking-[0.1em] uppercase text-[#f7c874]"
                  >
                    CARVE
                  </span>
                )}
                <span
                  data-testid="hud-state"
                  className="font-mono-erg text-sm font-semibold tracking-[0.08em] text-[#f3b55a]"
                >
                  {hud.leviathanState}
                </span>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-5 pt-2.5">
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]">
                  Speed
                </span>
                <div className="leading-none mt-0.5">
                  <span
                    ref={speedRef}
                    data-testid="hud-speed"
                    className="font-mono-erg text-[1.75rem] font-semibold text-[#fbf2e3]"
                  >
                    {hud.speed}
                  </span>
                  <span className="text-xs font-medium text-[#c7a982] ml-1">m/s</span>
                </div>
              </div>

              <div className="flex flex-col text-right">
                <span className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]">
                  FPS
                </span>
                <span
                  ref={fpsRef}
                  data-testid="hud-fps"
                  className="font-mono-erg text-base font-semibold text-[#e6d3b8] mt-1"
                >
                  {hud.fps}
                </span>
              </div>
            </div>

            {/* Minimalist Hairline Seismic Signature */}
            <div className="mt-2.5 pt-2 border-t border-[#e29d44]/20">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]/85">
                  Seismic
                </span>
                <span className="font-mono-erg text-[10px] tracking-[0.08em] uppercase text-[#c7a982]/80">
                  {hud.driftStepActive && hud.leviathanState !== 'RIDING' ? 'MASKED' : 'LIVE'}
                </span>
              </div>
              <svg
                viewBox="0 0 180 20"
                className="w-full h-[18px] block overflow-visible"
                aria-hidden="true"
              >
                <line
                  x1="0"
                  y1="10"
                  x2="180"
                  y2="10"
                  stroke="rgba(226, 157, 68, 0.22)"
                  strokeWidth="1"
                />
                <polyline
                  ref={seismicLineRef}
                  data-testid="hud-seismic-line"
                  fill="none"
                  stroke="#e29d44"
                  strokeWidth="1.35"
                  strokeLinejoin="round"
                  points="0,10 180,10"
                />
              </svg>
            </div>
          </div>

          {/* Minimalist Pointer-Lock Prompt — shown only when playing & mouse unlocked */}
          {hud.appMode === 'playing' && !hud.pointerLocked && (
            <button
              type="button"
              data-testid="pointer-lock-prompt"
              data-ui-interactive="true"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.requestPointerLock();
              }}
              className="fixed top-5 left-1/2 -translate-x-1/2 pointer-events-auto px-4 py-1.5 border border-[#e29d44]/40 hover:border-[#f5b95e] text-[#f6ead7]/90 font-mono-erg text-xs tracking-[0.12em] uppercase cursor-pointer transition-colors"
              style={{ backgroundColor: 'rgba(18, 13, 9, 0.62)' }}
            >
              Click to Resume Control
            </button>
          )}

          {/* Top-Right Compact Utility Controls */}
          <div
            data-ui-interactive="true"
            className="fixed top-5 right-6 flex items-center gap-2 pointer-events-auto"
          >
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
              title="Mute (M)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
              className="w-10 h-10 inline-flex items-center justify-center border border-[#e29d44]/35 hover:border-[#e29d44] text-[#f3e4cd] cursor-pointer transition-colors"
              style={{ backgroundColor: 'rgba(18, 13, 9, 0.78)' }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {hud.muted ? (
                  <path d="M22 9l-6 6M16 9l6 6" />
                ) : (
                  <path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause (P)"
              title="Pause (P)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.pause();
              }}
              className="w-10 h-10 inline-flex items-center justify-center border border-[#e29d44]/35 hover:border-[#e29d44] text-[#f3e4cd] cursor-pointer transition-colors"
              style={{ backgroundColor: 'rgba(18, 13, 9, 0.78)' }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Reset Gym (R)"
              title="Reset (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.reset();
              }}
              className="w-10 h-10 inline-flex items-center justify-center border border-[#e29d44]/35 hover:border-[#e29d44] text-[#f3e4cd] cursor-pointer transition-colors"
              style={{ backgroundColor: 'rgba(18, 13, 9, 0.78)' }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          </div>

          {/* Bottom-Center Contextual Prompt */}
          <div
            data-testid="hud-prompt"
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 text-center px-6 py-2.5 border max-w-[min(780px,94vw)] ${
              hud.canMount ? 'border-[#f5b95e]' : 'border-[#e29d44]/35'
            }`}
            style={{
              backgroundColor: hud.canMount
                ? 'rgba(38, 24, 11, 0.88)'
                : 'rgba(18, 13, 9, 0.80)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
            }}
          >
            <div className="font-mono-erg text-sm sm:text-[0.95rem] font-semibold tracking-[0.03em] text-[#fbf2e3]">
              {hud.prompt}
            </div>
            <div className="text-sm tracking-[0.04em] text-[#d0b898] mt-0.5">
              {hud.subPrompt}
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {isPaused && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-heading"
          className="fixed inset-0 z-30 flex items-center justify-center pointer-events-auto"
          style={{ backgroundColor: 'rgba(14, 10, 7, 0.68)' }}
        >
          <div
            className="w-[min(400px,90vw)] bg-[#1a130d] border border-[#e29d44]/45 p-7"
            style={{ boxShadow: '0 18px 48px rgba(0, 0, 0, 0.55)' }}
          >
            <h2
              id="pause-modal-heading"
              className="font-display-erg text-2xl tracking-[0.12em] text-[#fbf2e3] mb-4"
            >
              PAUSED
            </h2>

            <div className="grid grid-cols-2 gap-3 py-3.5 border-y border-[#e29d44]/25 mb-5">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]">
                  Leviathan State
                </div>
                <div className="font-mono-erg text-sm font-semibold text-[#f3b55a] mt-1">
                  {hud.leviathanState}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c7a982]">
                  Current Speed
                </div>
                <div
                  ref={pauseSpeedRef}
                  className="font-mono-erg text-base font-semibold text-[#e6d3b8] mt-1"
                >
                  {hud.speed} m/s
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.resume();
                }}
                className="min-h-[44px] px-6 py-2.5 bg-[#d98d30] hover:bg-[#eaa042] text-[#160f0a] border border-[#f4be72] text-base font-bold tracking-[0.1em] uppercase cursor-pointer transition-colors"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.reset();
                }}
                className="min-h-[42px] px-6 py-2 bg-[#2a1f16] hover:bg-[#3a2a1c] text-[#f4e6d0] border border-[#e29d44]/35 text-base font-semibold tracking-[0.08em] uppercase cursor-pointer transition-colors"
              >
                Restart Gym
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
