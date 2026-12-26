import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";

const FPS = 30;
const W = 1920;
const H = 1080;

// Source takes are 3840x2160 @30fps. All footage is real product footage:
// browser-take-v2 (full walkthrough, logged in), landing-take-v3 (landing page,
// re-recorded after the "Open NIVRA" fix), guest-opening-take-v3 (landing ->
// CLICK "Open NIVRA" -> app home, anonymous guest), terminal-take-v3 (fresh live
// demo run with the scenario header printed first), terminal-summaries-hold
// (the recording run's payoff screen, exe_1maqr0wtr2a9arqc9bgt6cvsn, held so the
// numbers stay on screen while the voice walks through them).
const BROWSER = staticFile("browser-take-v2.mp4");
const LANDING = staticFile("landing-take-v3.mp4");
const GUEST = staticFile("guest-opening-take-v3.mp4");
const TERMINAL = staticFile("terminal-take-v3.mp4");
const SUMMARIES = staticFile("terminal-summaries-hold.mp4");
const CLOSING = staticFile("browser-closing-hold.mp4");

type Zoom = {
  /** scale relative to the base fit (1 = fit, up to 1.8) */
  scale: number;
  /** focus point in source pixels (3840x2160 space) */
  cx: number;
  cy: number;
};

type Clip = {
  src: string;
  /** seconds into the take */
  from: number;
  /** seconds of footage to use */
  len: number;
  /** browser take: crop the top chrome (tab/address bar, ~180 source px) and side margins */
  browser?: boolean;
  zoom?: Zoom;
  zoomInFrames?: number;
};

type Scene = {
  start: number; // seconds in the final video
  clips: Clip[];
  callout?: string;
};

const SCENES: Scene[] = [
  // v3 slots (voiceover v3, Alice): S1 0-17.28, S2 17.78-38.58, S3 39.08-56.44,
  // S4 56.94-76.22, S5 76.72-117.28, S6 117.78-128.34, S7 128.84-139.32,
  // S8 139.82-151.58, S9 152.08-160.48. Each scene's clips sum to the next
  // scene's start so there is no black gap.
  // S1 0-17.78: landing hero — "Fork compute. Multiply intelligence."
  // Hero paints ~24s into the take; "Open NIVRA" button, not "Create an account".
  { start: 0, clips: [{ src: LANDING, from: 26, len: 17.78, browser: true }] },
  // S2 17.78-39.08: the problem — "Four agents shouldn't mean four setups",
  // then "How it works" (Prepare one machine / Fork it / Compare what came back).
  {
    start: 17.78,
    clips: [
      { src: LANDING, from: 52, len: 9, browser: true },
      { src: LANDING, from: 64, len: 12.3, browser: true },
    ],
  },
  // S3 39.08-56.94: guest opening — hero, CLICK "Open NIVRA", straight into
  // the app home (Overview). The click is at take-time ~39s; the Overview
  // paints ~48s, so the loading skeleton in between is cut out.
  {
    start: 39.08,
    clips: [
      { src: GUEST, from: 35, len: 5, browser: true },
      { src: GUEST, from: 48, len: 12.86, browser: true },
    ],
  },
  // S4 56.94-76.72: Projects, Templates, template detail (orderbook v1).
  {
    start: 56.94,
    clips: [
      { src: BROWSER, from: 84, len: 3, browser: true },
      { src: BROWSER, from: 91, len: 3, browser: true },
      { src: BROWSER, from: 99, len: 13.78, browser: true },
    ],
  },
  // S5 76.72-117.78: the payoff run in the terminal — SCENARIO FIRST.
  // Clip 1 (18s): the fresh live run — scenario header, `npm run demo`, the
  // run starting. Clip 2/3: the recording run's payoff screen (exact numbers
  // the voiceover quotes), held with a slow zoom down from the four summaries
  // to the restore proof. The fresh run's own numbers differ slightly
  // (A 11.3, D 44.6 -> 1.2), so its summaries are NOT used.
  {
    start: 76.72,
    clips: [
      {
        src: TERMINAL,
        from: 2,
        len: 18,
        zoom: { scale: 1.6, cx: 750, cy: 330 },
        zoomInFrames: 12,
      },
      {
        src: SUMMARIES,
        from: 0,
        len: 11.5,
        zoom: { scale: 1.6, cx: 1100, cy: 1300 },
        zoomInFrames: 12,
      },
      {
        src: SUMMARIES,
        from: 11.5,
        len: 11.56,
        zoom: { scale: 1.6, cx: 1100, cy: 1700 },
        zoomInFrames: 12,
      },
    ],
  },
  // S6 117.78-128.84: execution page — lineage graph + Branch A result.
  // (The page is a loading skeleton until ~117s into the take; clip starts
  // at 118, after it paints.)
  {
    start: 117.78,
    clips: [{ src: BROWSER, from: 118, len: 11.06, browser: true }],
  },
  // S7 128.84-139.82: Environments, environment detail, Checkpoints,
  // Artifacts, Forks, then the new execution form.
  {
    start: 128.84,
    clips: [
      { src: BROWSER, from: 136, len: 2, browser: true },
      { src: BROWSER, from: 143, len: 2.5, browser: true },
      { src: BROWSER, from: 150, len: 2, browser: true },
      { src: BROWSER, from: 156, len: 1.75, browser: true },
      { src: BROWSER, from: 163, len: 1.75, browser: true },
      { src: BROWSER, from: 170, len: 1, browser: true },
    ],
  },
  // S8 139.82-152.08: Settings — Virtax, Members, API keys, Models, Limits,
  // Audit (tab clicks at 175.79 / 182.09 / 188.39 / 194.68 / 201.08), then
  // Usage and Docs.
  {
    start: 139.82,
    clips: [
      { src: BROWSER, from: 174, len: 1.5, browser: true },
      { src: BROWSER, from: 176.5, len: 1.5, browser: true },
      { src: BROWSER, from: 182.8, len: 1.5, browser: true },
      { src: BROWSER, from: 189.1, len: 1.5, browser: true },
      { src: BROWSER, from: 195.4, len: 1.5, browser: true },
      { src: BROWSER, from: 201.8, len: 1.5, browser: true },
      { src: BROWSER, from: 215, len: 1.5, browser: true },
      { src: BROWSER, from: 220, len: 1.76, browser: true },
    ],
  },
  // S9 152.08-160.48: back on the finished execution — proof + close.
  // The raw take goes black after ~241.5s (browser closing at the end of
  // the recording), so this uses a hold file: the painted page 237-241.2,
  // frozen for the last 4.2s. The page is static in that range, so the
  // freeze is invisible.
  {
    start: 152.08,
    clips: [{ src: CLOSING, from: 0, len: 8.4, browser: true }],
    callout: "nivra-virtax.boxd.sh",
  },
];

/**
 * Render one clip. The video element is sized so the chosen source region
 * fills the 1920x1080 frame; a zoom animates scale around a focus point.
 */
const ClipView: React.FC<{ clip: Clip; durationInFrames: number }> = ({ clip, durationInFrames }) => {
  const frame = useCurrentFrame();
  const zoom = clip.zoom;
  const zoomFrames = clip.zoomInFrames ?? 12;
  const z = zoom
    ? interpolate(frame, [0, zoomFrames], [1, zoom.scale], { extrapolateRight: "clamp" })
    : 1;

  // Base fit: browser clips crop the chrome (source y 180..2160, x 160..3680 -> 3520x1980);
  // terminal clips use the full 3840x2160 frame.
  const region = clip.browser
    ? { x: 160, y: 180, w: 3520, h: 1980 }
    : { x: 0, y: 0, w: 3840, h: 2160 };
  const baseScale = W / region.w;
  const scale = baseScale * z;
  const vw = 3840 * scale;
  const vh = 2160 * scale;
  // Focus point: keep (cx, cy) at the centre of the frame while zooming.
  const fx = zoom ? zoom.cx : region.x + region.w / 2;
  const fy = zoom ? zoom.cy : region.y + region.h / 2;
  const left = W / 2 - fx * scale;
  const top = H / 2 - fy * scale;

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#000" }}>
      <div style={{ position: "absolute", left, top, width: vw, height: vh }}>
        <OffthreadVideo
          src={clip.src}
          style={{ width: "100%", height: "100%" }}
          startFrom={Math.round(clip.from * FPS)}
          endAt={Math.round((clip.from + clip.len) * FPS) - 1}
        />
      </div>
    </AbsoluteFill>
  );
};

// Captions are filled in from the voiceover word timings (captions.json).
// Placeholder: scene-level lines from voice.json, refined after Whisper.
import captions from "./captions.json";

const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const line = (captions as { start: number; end: number; text: string }[]).find(
    (c) => t >= c.start && t < c.end,
  );
  if (!line) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 36,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(0,0,0,0.72)",
          color: "#fff",
          fontFamily: "'DejaVu Sans', sans-serif",
          fontWeight: 700,
          fontSize: 40,
          lineHeight: 1.25,
          padding: "10px 22px",
          borderRadius: 10,
          maxWidth: 1500,
          textAlign: "center",
        }}
      >
        {line.text}
      </div>
    </div>
  );
};

export const Demo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {SCENES.map((scene, si) => {
        const sceneStart = Math.round(scene.start * FPS);
        let offset = 0;
        const els = scene.clips.map((clip, ci) => {
          const from = sceneStart + Math.round(offset * FPS);
          offset += clip.len;
          return (
            <Sequence key={`${si}-${ci}`} from={from} durationInFrames={Math.round(clip.len * FPS)}>
              <ClipView clip={clip} durationInFrames={Math.round(clip.len * FPS)} />
            </Sequence>
          );
        });
        const callout =
          scene.callout != null ? (
            <Sequence key={`${si}-callout`} from={sceneStart} durationInFrames={Math.round(10 * FPS)}>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 150,
                  display: "flex",
                  justifyContent: "center",
                  pointerEvents: "none",
                }}
              >
                <div
                  style={{
                    backgroundColor: "rgba(255,255,255,0.95)",
                    color: "#000",
                    fontFamily: "'DejaVu Sans', sans-serif",
                    fontWeight: 700,
                    fontSize: 44,
                    padding: "12px 28px",
                    borderRadius: 999,
                  }}
                >
                  {scene.callout}
                </div>
              </div>
            </Sequence>
          ) : null;
        return (
          <React.Fragment key={si}>
            {els}
            {callout}
          </React.Fragment>
        );
      })}
      <Audio src={staticFile("voiceover.wav")} />
      <Captions />
    </AbsoluteFill>
  );
};
