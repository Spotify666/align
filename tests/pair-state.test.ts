// Two phones, one ball: that they always end up agreeing (src/lib/pair-state.ts), whatever the
// connection and the people do. Each test runs two whole phones against each other; what is tried in
// real browsers over the real protocol is in tests/e2e/pair.mjs.
import { describe, expect, it } from "vitest";
import { PAIR_PROTOCOL } from "@/lib/pair";
import * as pair from "@/lib/pair-state";
import { Device, people, World } from "./helpers/two-phones";

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
/** Two phones, the second's clock out by `behind` ms. */
const two = (behind = 0) => {
  const world = new World();
  const first = new Device("first", world, 0, true, "side");
  const second = new Device("second", world, -behind, false, "side");
  return { world, first, second, both: people(first, second) };
};
const done = (first: Device, second: Device) => () => first.seen.stage === "done" && second.seen.stage === "done";
const joined = () => {
  const w = two();
  expect(w.world.run(20_000, w.both, () => w.first.seen.stage === "film" && w.second.seen.stage === "film" && w.second.seen.there)).toBe(true);
  return w;
};

describe("two phones that hear each other", () => {
  it("join, count down, and end on one result", () => {
    const { world, first, second, both } = two();
    expect(world.run(60_000, both, done(first, second))).toBe(true);
    expect(first.kept).toMatchObject({ peer: second.kept.me, role: "side", ball: 1, clip: "side 1", incoming: "front 1", outcome: { is: "same" } });
    // Both chose "From the side" (what both start with): the second takes the other place.
    expect(second.kept).toMatchObject({ peer: first.kept.me, role: "front", clip: "front 1", sent: "front 1", outcome: { is: "same" } });
  });

  it("show the same number before anyone says yes, and no number after", () => {
    const { world, first, second } = two();
    world.run(5_000);
    expect(first.seen.check).toMatch(/^\d\d$/);
    expect(second.seen.check).toBe(first.seen.check);
    first.does(pair.letIn(first.phone, first.now));
    world.run(3_000);
    expect([first.seen.check, second.seen.check]).toEqual([null, null]);
  });

  it.each([0, 40_000, -40_000, 86_400_000])("say \"Record now\" together with clocks %i ms apart", (apart) => {
    const { world, first, second, both } = two(apart);
    const random = seeded(3);
    world.trip = () => 40 + random() * 120;
    const now: number[] = [];
    world.run(60_000, () => {
      both();
      [first, second].forEach((d, i) => (now[i] ??= d.seen.stage === "record" ? world.t : (undefined as unknown as number)));
    }, () => now[0] !== undefined && now[1] !== undefined);
    expect(Math.abs(now[0]! - now[1]!)).toBeLessThanOrEqual(100);
    // Each counts 5, 4, 3, 2, 1: none missed, none twice.
    for (const d of [first, second]) expect(d.shown.filter((s) => s.seen.stage === "count").map((s) => s.seen.left).filter((x, i, xs) => x !== xs[i - 1])).toEqual([5, 4, 3, 2, 1]);
  });

  it("say little while nothing happens", () => {
    const { world, second } = joined();
    world.run(15_000);
    const from = world.log.length;
    world.run(60_000);
    expect(second.seen.there).toBe(true);
    expect(world.log.length - from).toBeLessThanOrEqual(26); // each is counted twice by the service: sent, and delivered
  });
});

describe("whatever is lost on the way", () => {
  it("any one message can be", () => {
    const plain = two();
    plain.world.run(60_000, plain.both, done(plain.first, plain.second));
    expect(plain.world.log.length).toBeGreaterThan(20);
    for (const { n } of plain.world.log) {
      const { world, first, second, both } = two();
      world.lost = (i) => i === n;
      expect(world.run(90_000, both, done(first, second)), `without message ${n} (${plain.world.log[n]!.m.t})`).toBe(true);
    }
  });

  it("a countdown still shows in time when its first word is", () => {
    const { world, first, second } = joined();
    world.run(15_000); // past the first quick beats
    let missed = 0;
    world.lost = (_, m) => m.t === "ping" && m.at.startAt !== null && missed++ < 1;
    first.does(pair.countDown(first.phone, first.now));
    world.run(300);
    expect(first.seen.told).toBe(false); // and the first phone knows it wasn't heard
    world.run(1_200);
    expect(second.seen).toMatchObject({ stage: "count", left: 4 });
    expect(first.seen.told).toBe(true);
  });

  it("any kind of message can be, for its first ten seconds", () => {
    for (const t of ["hello", "accept", "ping", "pong", "piece"] as const) {
      const { world, first, second, both } = two();
      let since: number | null = null;
      world.lost = (_, m) => m.t === t && world.t - (since ??= world.t) < 10_000;
      expect(world.run(120_000, both, done(first, second)), t).toBe(true);
    }
  });

  it("a third of everything can be, on a slow and uneven connection", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { world, first, second, both } = two(seed * 977);
      const random = seeded(seed);
      world.trip = () => 50 + random() * 900;
      world.lost = () => random() < 0.33;
      expect(world.run(300_000, both, done(first, second)), `seed ${seed}: ${first.seen.stage}, ${second.seen.stage}`).toBe(true);
      expect(first.kept.incoming).toBe(second.kept.sent);
    }
  });
});

describe("whatever a phone does", () => {
  const moments = Array.from({ length: 30 }, (_, i) => i * 1000 + 350);

  it.each(["first", "second"] as const)("the %s one can be reloaded at any moment", (who) => {
    for (const at of moments) {
      const w = two(12_345);
      const start = w.world.t;
      let left = true;
      const all = () => {
        w.both();
        if (left && w.world.t - start >= at) {
          left = false;
          w[who].reload();
        }
      };
      expect(w.world.run(90_000, all, () => !left && done(w.first, w.second)()), `after ${at} ms: ${w.first.seen.stage}, ${w.second.seen.stage}`).toBe(true);
    }
  });

  it.each(["first", "second"] as const)("the %s one can be locked for half a minute at any moment, whether or not it could say so", (who) => {
    for (const said of [true, false])
      for (const at of moments) {
        const w = two();
        const start = w.world.t;
        let was = 0;
        const all = () => {
          w.both();
          if (was === 0 && w.world.t - start >= at) {
            was = 1;
            w[who].leave(said);
          } else if (was === 1 && w.world.t - start >= at + 30_000) {
            was = 2;
            w[who].back();
          }
        };
        expect(w.world.run(150_000, all, () => was === 2 && done(w.first, w.second)()), `after ${at} ms: ${w.first.seen.stage}, ${w.second.seen.stage}`).toBe(true);
      }
  });

  it.each(["first", "second"] as const)("the %s one can lose its connection for twenty seconds at any moment", (who) => {
    for (const at of moments) {
      const w = two();
      const start = w.world.t;
      let was = 0;
      const all = () => {
        w.both();
        if (was === 0 && w.world.t - start >= at) {
          was = 1;
          w[who].network(false);
        } else if (was === 1 && w.world.t - start >= at + 20_000) {
          was = 2;
          w[who].network(true);
        }
      };
      expect(w.world.run(150_000, all, () => was === 2 && done(w.first, w.second)()), `after ${at} ms: ${w.first.seen.stage}, ${w.second.seen.stage}`).toBe(true);
    }
  });

  it("all of it can happen to both, over and over, and they still end on one result", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const w = two(seed * 311);
      const random = seeded(seed * 7919);
      const calm = w.world.t + 90_000;
      w.world.trip = () => 40 + random() * 600;
      w.world.lost = () => w.world.t < calm && random() < 0.25;
      const all = () => {
        w.both();
        for (const d of [w.first, w.second]) {
          if (w.world.t >= calm) {
            if (!d.online) d.network(true);
            if (!d.awake) d.back();
          } else if (random() < 0.004) {
            const what = random();
            if (what < 0.3) d.reload();
            else if (what >= 0.65) d.network(!d.online);
            else if (d.awake) d.leave(random() < 0.5);
            else d.back();
          }
        }
      };
      expect(w.world.run(240_000, all, () => w.world.t > calm && done(w.first, w.second)()), `seed ${seed}: ${w.first.seen.stage}, ${w.second.seen.stage}`).toBe(true);
      expect(w.first.kept.incoming, `seed ${seed}`).toBe(w.second.kept.sent);
    }
  });

  it("says that it is away, and that it doesn't answer, as two different things", () => {
    const { world, first, second } = joined();
    second.leave();
    world.run(30_000);
    expect(first.seen).toMatchObject({ there: false, away: true, stage: "film" });
    second.back();
    world.run(2_000);
    expect(first.seen).toMatchObject({ there: true, away: false });
    second.leave(false);
    world.run(30_000);
    expect(first.seen).toMatchObject({ there: false, away: false, stage: "film" });
  });

  it("doesn't start a countdown the other phone isn't there to hear", () => {
    const { world, first, second } = joined();
    second.leave();
    world.run(2_000);
    first.does(pair.countDown(first.phone, first.now));
    expect(first.kept.startAt).toBeNull();
  });
});

describe("who is let in", () => {
  it("nobody, until the first phone says yes; and one that is told no can ask again", () => {
    const { world, first, second } = two();
    world.run(5_000);
    first.does(pair.turnAway(first.phone));
    world.run(10_000);
    expect(second.seen).toMatchObject({ refused: "no", stage: "join", check: null });
    expect(first.seen.check).toBeNull();
    second.sets(pair.askAgain(second.phone, "second-2"));
    world.run(3_000);
    expect(first.seen.check).toMatch(/^\d\d$/);
    expect(second.seen).toMatchObject({ refused: null, check: first.seen.check });
  });

  it("a no that is lost on the way is said again, and the first phone isn't asked twice", () => {
    const { world, first, second } = two();
    world.run(5_000);
    let missed = 0;
    world.lost = (_, m) => m.t === "refuse" && missed++ < 1;
    first.does(pair.turnAway(first.phone));
    const asked: Array<string | null> = [];
    world.run(6_000, () => asked.push(first.seen.check));
    expect(asked.every((check) => check === null)).toBe(true);
    expect(second.seen.refused).toBe("no");
  });

  it("the number asked about doesn't change while a third phone asks too", () => {
    const { world, first, second } = two();
    world.run(3_000);
    const third = new Device("third", world, 0, false);
    const asked = new Set<string | null>();
    world.run(20_000, () => asked.add(first.seen.check));
    expect([...asked]).toEqual([second.seen.check]);
    expect(third.seen.check).not.toBe(second.seen.check); // so whoever holds it sees it isn't them
    first.does(pair.letIn(first.phone, first.now));
    world.run(6_000);
    expect(second.seen.stage).toBe("film");
    expect(third.seen).toMatchObject({ stage: "join", refused: "taken" });
  });

  it("a phone that comes back as a new one, once the old one is silent; the old one is told if it returns", () => {
    const { world, first, second } = joined();
    second.leave(false); // its tab was closed, and what it kept went with it
    const again = new Device("again", world, 0, false);
    world.run(4_000);
    expect(again.seen.refused).toBe("taken");
    world.run(20_000);
    expect(first.seen).toMatchObject({ stage: "join", check: again.seen.check });
    first.does(pair.letIn(first.phone, first.now));
    world.run(3_000);
    expect([first.seen.stage, again.seen.stage]).toEqual(["film", "film"]);
    second.back();
    world.run(3_000);
    expect(second.seen).toMatchObject({ stage: "join", refused: "taken" });
    expect(first.seen.there).toBe(true);
  });

  it("a wrong code says nobody has it; a phone with another version of Aline is told apart", () => {
    const { world, first, second } = two();
    second.sets({ ...second.phone, kept: { ...second.kept, code: "XYZ789" } });
    world.run(5_000);
    expect(second.seen.nobody).toBe(false); // too soon to say
    world.run(5_000);
    expect(second.seen.nobody).toBe(true);
    first.does(pair.hear(first.phone, { t: "hello", from: "old", role: "front", protocol: "aline.pair/1", host: false }, first.now));
    expect(first.seen).toMatchObject({ version: true, check: null });
    expect(PAIR_PROTOCOL).not.toBe("aline.pair/1");
  });
});

describe("one ball after another", () => {
  it.each(["first", "second"] as const)("the %s phone can film it again, and the other goes along", (who) => {
    const w = two();
    w.world.run(60_000, w.both, done(w.first, w.second));
    w[who].does(pair.anotherBall(w[who].phone, w[who].now));
    expect(w.world.run(60_000, w.both, () => w.first.kept.ball === 2 && done(w.first, w.second)())).toBe(true);
    expect(w.first.kept).toMatchObject({ clip: "side 2", incoming: "front 2" });
  });

  it("both at the same moment is one new ball, not two", () => {
    const { world, first, second, both } = two();
    world.run(60_000, both, done(first, second));
    for (const d of [first, second]) d.does(pair.anotherBall(d.phone, d.now));
    world.run(5_000);
    expect([first.kept.ball, second.kept.ball, first.seen.stage, second.seen.stage]).toEqual([2, 2, "film", "film"]);
  });

  it("a phone away with the last ball's clip comes back to the new ball, not to the old clip", () => {
    const { world, first, second } = joined();
    first.does(pair.haveFilmed(first.phone, first.now));
    world.run(2_000);
    expect(second.seen.stage).toBe("clip"); // filmed on one phone is filmed on both
    second.leave();
    first.does(pair.anotherBall(first.phone, first.now));
    world.run(5_000);
    second.sets({ ...second.phone, kept: pair.chooseClip(second.kept, "front 1") });
    second.back();
    world.run(3_000);
    expect(second.kept).toMatchObject({ ball: 2, clip: null });
    expect([first.seen.stage, second.seen.stage]).toEqual(["film", "film"]);
  });

  it("two clips that aren't the same ball say why on both phones; another clip asks the question again", () => {
    const { world, first, second } = joined();
    first.does(pair.haveFilmed(first.phone, first.now));
    first.sets({ ...first.phone, kept: pair.chooseClip(first.kept, "side 1") });
    second.sets({ ...second.phone, kept: pair.chooseClip(second.kept, "front 1") });
    second.sets(pair.sending(second.phone, "front 1"));
    world.run(3_000);
    expect(first.kept.incoming).toBe("front 1");
    expect(second.kept.outcome).toEqual({ is: "kept" });
    first.does(pair.decided(first.phone, { is: "apart", why: "movement" }, first.now));
    world.run(2_000);
    expect(second.kept.outcome).toEqual({ is: "apart", why: "movement" });
    second.sets({ ...second.phone, kept: pair.chooseClip(second.kept, "another") });
    expect(second.kept).toMatchObject({ sent: null, outcome: null });
    second.sets(pair.sending(second.phone, "another"));
    world.run(12_000);
    expect(first.kept).toMatchObject({ incoming: "another", outcome: null });
    expect(second.kept.outcome).toEqual({ is: "kept" });
  });

  it("ends on both phones when one ends it", () => {
    const { world, first, second } = joined();
    first.does({ phone: first.phone, say: [{ t: "bye", from: first.kept.me }] });
    world.run(1_000);
    expect(second.ended).toBe(true);
  });
});
