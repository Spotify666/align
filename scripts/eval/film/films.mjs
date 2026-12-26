// The films with a known answer (make.mjs draws them, scripts/checks/answers.mjs asks the app).
// truth.shot: what is played: "front_foot_defence", "back_foot_defence", another shot's name, or
// "none"; truth.fix: the measure the fault put in on purpose shows in (null: nothing to fix, or not
// said); truth.view: where the camera stood.
const side = { yaw: 0 }, leg = { yaw: 180 }, end = { yaw: 90, w: 720, h: 1280 }, behind = { yaw: -90, w: 720, h: 1280 };
const film = (id, shot, truth, film, rec) => ({ id, truth: { hand: film.hand ?? "right", view: film.yaw === 90 ? "front_on" : film.yaw === -90 ? "behind" : "side_on", ...truth }, film: { shot, ...film }, rec });
const FFD = { shot: "front_foot_defence" }, BFD = { shot: "back_foot_defence" };

export const FILMS = [
  // The two shots Aline grades, from every place it reads them, for both hands.
  film("ffd-side", "textbook_ffd", { ...FFD, fix: null }, { ...side }),
  film("ffd-side-left", "textbook_ffd", { ...FFD, fix: null }, { ...side, hand: "left" }),
  film("ffd-leg", "textbook_ffd", { ...FFD, fix: null }, { ...leg }),
  film("ffd-end", "textbook_ffd", { ...FFD, fix: null }, { ...end }),
  film("ffd-end-left", "textbook_ffd", { ...FFD, fix: null }, { ...end, hand: "left" }),
  film("ffd-behind", "textbook_ffd", { ...FFD, fix: null }, { ...behind }),
  film("bfd-side", "textbook_bfd", { ...BFD, fix: null }, { ...side }),
  film("bfd-side-left", "textbook_bfd", { ...BFD, fix: null }, { ...side, hand: "left" }),
  film("bfd-leg", "textbook_bfd", { ...BFD, fix: null }, { ...leg }),
  film("bfd-end", "textbook_bfd", { ...BFD, fix: null }, { ...end }),
  film("bfd-end-left", "textbook_bfd", { ...BFD, fix: null }, { ...end, hand: "left" }),
  film("bfd-behind", "textbook_bfd", { ...BFD, fix: null }, { ...behind }),
  // Other shots: never to be called a defence.
  ...["drive", "pull", "cut", "sweep"].flatMap((s) => [film(`${s}-side`, s, { shot: s }, { ...side }), film(`${s}-end`, s, { shot: s }, { ...end }), film(`${s}-side-left`, s, { shot: s }, { ...side, hand: "left" })]),
  film("leave-side", "leave", { shot: "leave" }, { ...side }),
  film("leave-end", "leave", { shot: "leave" }, { ...end }),
  film("none-side", "none", { shot: "none" }, { ...side }),
  film("none-end", "none", { shot: "none" }, { ...end }),
];
