import { expect, it } from "vitest";
import { fitMousePk } from "./pk-fit";

const times = [0.08, 0.25, 0.5, 1, 2, 4, 8, 12, 20, 24, 36, 48];

function data(concentration: (time: number) => number) {
  return times.map((time) => [time, concentration(time)] as const);
}

function bateman(time: number, ka: number, ke: number) {
  return (
    ((10 * ka) / (ka - ke)) * (Math.exp(-ke * time) - Math.exp(-ka * time))
  );
}

it("recovers a one-compartment IV bolus and PO absorption using paired samples", () => {
  const intravenous = (time: number) => 140 * Math.exp(-0.21 * time);
  const oral = (time: number) => 0.32 * 140 * bateman(time, 1.05, 0.21);
  const { IV, PO } = fitMousePk({ IV: data(intravenous), PO: data(oral) });
  expect(IV?.compartments).toBe(1);
  expect(IV?.concentration(0)).toBeCloseTo(140, 7);
  expect(IV?.halfLife).toBeCloseTo(Math.LN2 / 0.21, 7);
  expect(PO?.concentration(0)).toBe(0);
  expect(PO?.bioavailability).toBeCloseTo(0.32, 3);
  expect(PO?.concentration(3)).toBeCloseTo(oral(3), 1);
});

it("retains a rapid IV distribution phase and handles slower oral absorption", () => {
  const intravenous = (time: number) =>
    450 * Math.exp(-2.8 * time) + 90 * Math.exp(-0.18 * time);
  const oral = (time: number) =>
    0.3 * (450 * bateman(time, 0.09, 2.8) + 90 * bateman(time, 0.09, 0.18));
  const { IV, PO } = fitMousePk({ IV: data(intravenous), PO: data(oral) });
  expect(IV?.compartments).toBe(2);
  for (const time of [0, 0.15, 3, 16, 32]) {
    expect(IV!.concentration(time) / intravenous(time)).toBeCloseTo(1, 1);
  }
  expect(PO?.halfLife).toBeCloseTo(Math.LN2 / 0.09, 1);
  expect(PO?.bioavailability).toBeCloseTo(0.3, 2);
});

it("leaves oral concentrations as observations when no dose-aligned IV fit or peak exists", () => {
  const PO = [
    [1, 27],
    [3, 20],
    [5, 12],
    [7, 4],
  ] as const;
  expect(fitMousePk({ PO })).toEqual({});
  const { IV, PO: oral } = fitMousePk({
    IV: [
      [1, 80],
      [3, 40],
      [5, 20],
    ],
    PO,
  });
  expect(IV?.halfLife).toBeCloseTo(2);
  expect(oral).toBeUndefined();
});
