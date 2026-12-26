"use client";
// Playing a shot in a report: its own video while that is still open (each picture the browser shows
// is drawn with the tracks of that same picture, so the two can't drift), else the batter drawn from
// the tracks, moving between them. Nothing moves until someone presses play; when the shot has
// played, it comes to rest where the picture says something: on the thing to fix, else on contact.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const SLOW = 0.25;

/** Where a time falls among the frames: part of the way from one to the next. */
export function frameAtTime(times: readonly number[], t: number): number {
  let [lo, hi] = [0, times.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid - 1;
  }
  const next = times[lo + 1];
  if (next === undefined || t <= times[lo]!) return lo;
  return lo + Math.min(1, (t - times[lo]!) / Math.max(1e-9, next - times[lo]!));
}

/** Draws a frame, or part of the way between two; from the video when it is there and on that frame. */
export type DrawFrame = (frame: number, video: HTMLVideoElement | null, playing: boolean) => void;

export interface ShotPlayer {
  /** The clip's own video goes here, when there is one to play. */
  video: RefObject<HTMLVideoElement | null>;
  frame: number;
  playing: boolean;
  slow: boolean;
  setSlow: (slow: boolean) => void;
  /** Stops on a frame. */
  go: (frame: number) => void;
  toggle: () => void;
  /** Draws the frame it is stopped on again: the video has arrived there, or the picture's box changed size. */
  redraw: () => void;
}

export function useShotPlayer({ times, film, rest, draw }: {
  /** The time of every frame, in seconds: the video and the tracks share this one clock. */
  times: readonly number[];
  /** Whether the clip's own video is there to play. */
  film: boolean;
  /** The frame it starts on, and comes back to when it has played. */
  rest: number;
  draw: DrawFrame;
}): ShotPlayer {
  const video = useRef<HTMLVideoElement>(null);
  const last = times.length - 1;
  const [frame, setFrame] = useState(rest);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(true);
  const now = useRef({ frame, rest, draw, playing });
  useLayoutEffect(() => {
    now.current = { frame, rest, draw, playing };
  });
  const redraw = useCallback(() => {
    const { frame: f, draw: on, playing: moving } = now.current;
    if (!moving) on(f, video.current, false);
  }, []);

  const go = useCallback((f: number) => {
    setPlaying(false);
    setFrame(Math.max(0, Math.min(last, f)));
  }, [last]);
  const toggle = () => {
    // From the start, unless someone stopped part of the way through.
    if (!playing && (frame === rest || frame >= last)) setFrame(0);
    setPlaying(!playing);
  };

  // Stopped: the video goes to the frame, and is drawn once it is there; without one, drawn at once.
  useEffect(() => {
    if (playing) return;
    const v = video.current;
    const to = times[frame] ?? 0;
    if (film && v && Math.abs(v.currentTime - to) > 0.002) v.currentTime = to;
    else draw(frame, v, false);
  }, [frame, draw, film, times, playing]);

  useEffect(() => {
    if (!playing || last < 1) return;
    const v = video.current;
    let raf = 0;
    let stopped = false;
    const finish = () => {
      stopped = true;
      setPlaying(false);
      setFrame(now.current.rest);
    };
    const from = times[now.current.frame] ?? times[0]!;
    const rate = slow ? SLOW : 1;

    if (film && v) {
      const onTime = (t: number) => {
        if (stopped) return;
        const f = Math.round(frameAtTime(times, t + 0.001));
        now.current.draw(f, v, true);
        setFrame(f);
        if (f >= last || t >= times[last]! - 0.001) {
          v.pause();
          finish();
        }
      };
      type OnFrame = (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      const onFrame = (v as unknown as { requestVideoFrameCallback?: OnFrame }).requestVideoFrameCallback?.bind(v);
      const byFrame = (_: number, meta: { mediaTime: number }) => {
        onTime(meta.mediaTime);
        if (!stopped) onFrame!(byFrame);
      };
      const byClock = () => {
        onTime(v.currentTime);
        if (!stopped) raf = requestAnimationFrame(byClock);
      };
      v.currentTime = from;
      v.playbackRate = rate;
      // A video can end a little before the last picture that was read from it.
      v.addEventListener("ended", finish);
      if (onFrame) onFrame(byFrame);
      else raf = requestAnimationFrame(byClock);
      v.play().catch(() => !stopped && setPlaying(false));
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
        v.removeEventListener("ended", finish);
        v.pause();
        v.playbackRate = 1;
      };
    }

    let began = 0;
    const tick = (at: number) => {
      began ||= at;
      const t = from + ((at - began) / 1000) * rate;
      if (t >= times[last]!) return finish();
      const f = frameAtTime(times, t);
      now.current.draw(f, null, true);
      setFrame(Math.floor(f));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, slow, times, last, film]);

  return { video, frame, playing, slow, setSlow, go, toggle, redraw };
}
