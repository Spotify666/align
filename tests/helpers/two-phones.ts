// Two phones and the people holding them, run against each other in made-up time over a connection
// that can do everything a real one does: be slow, lose messages, go away and come back; and phones
// that are locked, reloaded or put away to check a clip. The phones are the app's own rules
// (src/lib/pair-state.ts); the people do what the screen in front of them says.
import { RESEND_EVERY_MS, type PairMessage, type Role } from "@/lib/pair";
import * as pair from "@/lib/pair-state";
import type { Phone, Seen, Step } from "@/lib/pair-state";

const TICK = 50;

export class Device {
  phone: Phone;
  /** Everything this phone showed, one entry for each change. */
  shown: Array<{ at: number; seen: Seen }> = [];
  ended = false;
  /** Its page is open and on the screen; it has a connection. */
  awake = true;
  online = true;
  sentAt = -Infinity;
  constructor(
    readonly name: string,
    readonly world: World,
    /** Its clock against the world's (ms). */
    readonly clock: number,
    host: boolean,
    role: Role = "side",
    code = "ABC234",
  ) {
    this.phone = { kept: pair.begin(code, host, role, `${name}-1`, this.now), link: pair.unheard() };
    world.devices.push(this);
    this.phone = pair.connected(this.phone, true, this.now);
  }
  get now() {
    return this.world.t + this.clock;
  }
  get seen(): Seen {
    return pair.seen(this.phone, this.now);
  }
  get kept() {
    return this.phone.kept;
  }
  does({ phone, say, ended }: Step) {
    this.phone = phone;
    if (ended) this.ended = true;
    if (this.online) say.forEach((m) => this.world.carry(this, m));
  }
  sets(phone: Phone) {
    this.phone = phone;
  }
  /** The page is loaded again: only what the phone keeps is left (through text, as storage does). */
  reload() {
    this.phone = { kept: JSON.parse(JSON.stringify(this.phone.kept)), link: pair.unheard() };
    this.phone = pair.connected(this.phone, this.online, this.now);
  }
  /** Locked, or gone to check its clip: a last word, then nothing until it is back. */
  leave(said = true) {
    if (said) this.does(pair.hidden(this.phone, true, this.now));
    this.awake = false;
  }
  back() {
    this.awake = true;
    this.phone = pair.connected(this.phone, this.online, this.now);
    this.does(pair.hidden(this.phone, false, this.now));
  }
  network(yes: boolean) {
    this.online = yes;
    this.phone = pair.connected(this.phone, yes, this.now);
  }
}

export class World {
  t = Date.parse("2026-12-26T10:00:00Z");
  devices: Device[] = [];
  /** Every message that was sent, in order. */
  log: Array<{ n: number; at: number; from: string; m: PairMessage }> = [];
  private going: Array<{ to: Device; m: PairMessage; at: number }> = [];
  /** How long a message takes (ms), and which are lost: both as the test likes. */
  trip: () => number = () => 60;
  lost: (n: number, m: PairMessage, from: string, to: string) => boolean = () => false;

  carry(from: Device, m: PairMessage) {
    const n = this.log.length;
    this.log.push({ n, at: this.t, from: from.name, m });
    for (const to of this.devices) if (to !== from && to.kept.code === from.kept.code && !this.lost(n, m, from.name, to.name)) this.going.push({ to, m: JSON.parse(JSON.stringify(m)), at: this.t + this.trip() });
  }
  /** Time passes; `people` do what they do at each moment. */
  run(ms: number, people: () => void = () => undefined, until: () => boolean = () => false): boolean {
    for (const end = this.t + ms; this.t < end; ) {
      this.t += TICK;
      const now = this.going.filter((g) => g.at <= this.t);
      this.going = this.going.filter((g) => g.at > this.t);
      for (const { to, m } of now)
        if (to.awake && to.online && !to.ended) {
          to.does(pair.hear(to.phone, m, to.now));
          // The first phone keeps the result that arrives (the app saves it first: pair-live.ts).
          if (m.t === "piece" && to.kept.host && m.from === to.kept.peer && m.ball === to.kept.ball) to.does(pair.arrived(to.phone, m.data, false, to.now));
        }
      for (const d of this.devices)
        if (d.awake && !d.ended) {
          d.does(pair.beat(d.phone, d.now));
          const { host, sent, clip, outcome, ball, me } = d.kept;
          if (!host && sent && sent === clip && !outcome && d.seen.there && d.now - d.sentAt > RESEND_EVERY_MS) {
            d.sentAt = d.now;
            d.does({ phone: d.phone, say: [{ t: "piece", from: me, ball, msg: sent, index: 0, count: 1, data: sent }] });
          }
          const last = d.shown.at(-1);
          if (!last || JSON.stringify(last.seen) !== JSON.stringify(d.seen)) d.shown.push({ at: this.t, seen: d.seen });
        }
      people();
      if (until()) return true;
    }
    return false;
  }
}

/** Two people, each doing what their own screen says and nothing else, until both angles are one result. */
export function people(first: Device, second: Device) {
  const did = new Map<string, number>();
  /** Not faster than a person: a moment to read the screen, then once. */
  const soon = (key: string, ready: boolean, act: () => void) => {
    if (!ready) return void did.delete(key);
    const since = did.get(key) ?? first.world.t;
    did.set(key, since);
    if (first.world.t - since >= 800) {
      did.delete(key);
      act();
    }
  };
  return () => {
    const [a, b] = [first, second];
    if (a.awake) {
      const s = a.seen;
      // They look at both screens, and say yes only when both show the same number.
      soon("yes", s.stage === "join" && !!s.check && b.awake && b.seen.check === s.check, () => a.does(pair.letIn(a.phone, a.now)));
      soon("start", s.stage === "film" && s.there, () => a.does(pair.countDown(a.phone, a.now)));
      soon("clip a", s.stage === "clip" && !a.kept.clip, () => a.sets({ ...a.phone, kept: pair.chooseClip(a.kept, `side ${a.kept.ball}`) }));
      soon("compare", !!a.kept.clip && !!a.kept.incoming && !a.kept.outcome, () => a.does(pair.decided(a.phone, { is: "same" }, a.now)));
    }
    if (b.awake) {
      const s = b.seen;
      soon("clip b", s.stage === "clip" && !b.kept.clip, () => b.sets({ ...b.phone, kept: pair.chooseClip(b.kept, `front ${b.kept.ball}`) }));
      soon("send", s.stage === "clip" && !!b.kept.clip && !b.kept.sent, () => b.sets(pair.sending(b.phone, b.kept.clip!)));
    }
  };
}
