"use client";
// Shots in motion (/models/motion): a real front-foot defence and the examples made from it, played by Aline's
// batter: slowed, stopped at any moment, and turned to any side. The filmed one is seen only from where its one camera
// stood: how near each part was, that camera only guessed. It changes nothing and saves nothing.

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { MomentLine } from "@/components/common/moment-line";
import { Pills } from "@/components/common/pills";
import { Scrub } from "@/components/common/scrub";
import { Pause, Play } from "@/components/icons";
import { add, mul, type V3 } from "@/engine/rig";
import { drawnAs, type AgeView } from "@/lib/age-view";
import { SHOTS_IN_MOTION } from "@/lib/motion/all";
import { wholeOf } from "@/lib/motion/moving";
import { cameraFor, framing } from "@/lib/motion/view";
import { loadProfile } from "@/lib/store";

const BatterView = dynamic(() => import("./batter-view").then((m) => m.BatterView), { ssr: false });
const noSubscribe = () => () => {};

const SIZE = { W: 360, H: 400 } as const;
const SPEEDS = [
  { id: "quarter", label: "Slowest", by: 0.25 },
  { id: "half", label: "Slow", by: 0.5 },
  { id: "full", label: "Real speed", by: 1 },
] as const;
type Speed = (typeof SPEEDS)[number]["id"];
/** Where he is seen from: the pills' own sides, and anywhere between by dragging him round. */
const SIDES = [
  { id: "side", label: "Side", yaw: 0, pitch: 0 },
  { id: "front", label: "Front", yaw: 90, pitch: 0 },
  { id: "round", label: "3D", yaw: 38, pitch: 14 },
] as const;
type Side = (typeof SIDES)[number]["id"];
const ZOOMS = [
  { id: "whole", label: "Whole" },
  { id: "hands", label: "Hands" },
  { id: "feet", label: "Feet" },
] as const;
type Zoom = (typeof ZOOMS)[number]["id"];
const SHORT: Record<string, string> = { "Top of the backlift": "Backlift" };

export function MotionInspector() {
  const [id, setId] = useState<string>(SHOTS_IN_MOTION[0]!.id);
  const shot = SHOTS_IN_MOTION.find((m) => m.id === id)!;
  const contact = shot.moments[shot.moments.length - 1]!.t;
  const [t, setT] = useState(contact);
  const [side, setSide] = useState<Side>("side");
  const [turn, setTurn] = useState({ yaw: 0, pitch: 0 });
  const [zoom, setZoom] = useState<Zoom>("whole");
  const [speed, setSpeed] = useState<Speed>("half");
  const [playing, setPlaying] = useState(false);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const who = useSyncExternalStore(noSubscribe, () => drawnAs(loadProfile().ageBand), () => "adult" as AgeView);
  const drag = useRef<{ x: number; y: number; from: typeof turn } | null>(null);

  const pose = useMemo(() => shot.poseAt(t), [shot, t]);
  const whole = useMemo(() => framing(wholeOf(shot), SIZE, shot.filmed ? 0 : null), [shot]);
  const camera = useMemo(() => {
    const seen = shot.filmed ? { yaw: 0, pitch: 0 } : turn;
    if (zoom === "whole") return cameraFor({ ...SIZE, ...whole, ...seen });
    const about: V3 = zoom === "hands" && pose.bat_handle ? pose.bat_handle : mul(add(pose.front_ankle, pose.back_ankle), 0.5);
    const scale = zoom === "hands" ? 780 : 460;
    return cameraFor({ ...SIZE, ...seen, scale, groundY: SIZE.H / 2 + about[1] * scale * Math.cos((seen.pitch * Math.PI) / 180), centre: [about[0], about[2]] });
  }, [shot, turn, zoom, pose, whole]);

  const stopAt = (x: number) => {
    setPlaying(false);
    setT(Math.max(shot.from, Math.min(shot.to, x)));
  };

  // Playing: the shot's own clock, slowed; it stops at the end. Nothing runs while it is stopped.
  useEffect(() => {
    if (!playing) return;
    const by = SPEEDS.find((x) => x.id === speed)!.by;
    let [raf, last] = [0, 0];
    const step = (now: number) => {
      if (last) {
        let done = false;
        setT((x) => {
          const next = x + ((now - last) / 1000) * by;
          done = next >= shot.to;
          return Math.min(next, shot.to);
        });
        if (done) return setPlaying(false);
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, shot, speed]);

  const grab = (e: PointerEvent) => {
    if (shot.filmed) return;
    drag.current = { x: e.clientX, y: e.clientY, from: turn };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pull = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setSide("round");
    setTurn({ yaw: Math.round(d.from.yaw - (e.clientX - d.x) * 0.6), pitch: Math.max(0, Math.min(60, Math.round(d.from.pitch + (e.clientY - d.y) * 0.3))) });
  };
  const letGo = () => void (drag.current = null);

  const phase = shot.phaseAt(t);
  const current = shot.moments.reduce<number | null>((at, m, i) => (t >= m.t - 1e-6 ? i : at), null);
  const held = playing ? null : shot.moments.findIndex((m) => Math.abs(m.t - t) < 0.006);
  // The slider counts in hundredths of a second from the shot's start.
  const steps = Math.round((shot.to - shot.from) * 100);

  return (
    <div>
      <Pills
        label="Shot"
        labelHidden
        columns={2}
        options={SHOTS_IN_MOTION.map((m) => ({ id: m.id, label: m.name }))}
        value={id}
        onChange={(next) => {
          const m = SHOTS_IN_MOTION.find((x) => x.id === next)!;
          setPlaying(false);
          setId(next);
          setT(m.moments[m.moments.length - 1]!.t);
        }}
      />

      <div className="panel mt-4 overflow-hidden">
        <div
          className={`relative mx-auto w-full max-w-md select-none ${shot.filmed ? "" : "touch-pan-y cursor-grab active:cursor-grabbing"}`}
          style={{ aspectRatio: `${SIZE.W} / ${SIZE.H}` }}
          onPointerDown={grab}
          onPointerMove={pull}
          onPointerUp={letGo}
          onPointerCancel={letGo}
        >
          <BatterView pose={pose} camera={camera} who={who} onReady={setDrawn} />
          {drawn === false && <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-fg-muted">This device can&apos;t draw the batter.</p>}
        </div>
      </div>

      <MomentLine
        moments={shot.moments.map((m) => SHORT[m.label] ?? m.label)}
        current={current}
        held={held === null || held < 0 ? null : held}
        onPick={(i) => stopAt(shot.moments[i]!.t)}
      />
      <p className="mt-2 min-h-[3.75rem]" aria-live="polite">
        <span className="font-semibold">{phase.label}.</span> <span className="text-fg-muted">{phase.cue}</span>
      </p>

      <Scrub value={Math.round((t - shot.from) * 100)} max={steps} onPick={(v) => stopAt(shot.from + v / 100)} aria-label="Moment in the shot" aria-valuetext={`${phase.label}, ${(t - shot.from).toFixed(1)} seconds in`} />
      <button
        type="button"
        className="btn btn-primary mt-2 min-w-32"
        onClick={() => {
          if (!playing && t >= shot.to - 1e-6) setT(shot.from);
          setPlaying(!playing);
        }}
      >
        {playing ? <Pause size={18} /> : <Play size={18} />} {playing ? "Pause" : "Play"}
      </button>

      <div className="mt-8 space-y-6">
        {shot.filmed ? (
          <p className="text-sm text-fg-subtle">Filmed by one camera, so it is seen from where that camera stood.</p>
        ) : (
          <Pills
            label="Seen from"
            options={SIDES}
            value={side}
            onChange={(next) => {
              const { yaw, pitch } = SIDES.find((x) => x.id === next)!;
              setSide(next);
              setTurn({ yaw, pitch });
            }}
          />
        )}
        {!shot.filmed && side === "round" && (
          <label className="block">
            <span className="text-sm font-semibold">Turn them round</span>
            <Scrub className="mt-1" value={((turn.yaw % 360) + 360) % 360} max={360} onPick={(yaw) => setTurn({ ...turn, yaw })} aria-valuetext={`${((turn.yaw % 360) + 360) % 360} degrees round from the side`} />
          </label>
        )}
        <Pills label="Look at" options={ZOOMS} value={zoom} onChange={setZoom} />
        <Pills label="Speed" options={SPEEDS} value={speed} onChange={setSpeed} />
        {!shot.filmed && <p className="text-sm text-fg-subtle">Made by Aline from a real batter&apos;s movement.</p>}
      </div>
    </div>
  );
}
