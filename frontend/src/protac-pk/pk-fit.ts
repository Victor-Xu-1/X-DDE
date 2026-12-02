import { pkRoutes } from "./endpoints";

type Sample = readonly [time: number, concentration: number];
type Component = { rate: number; amplitude: number };
type Disposition = { components: Component[]; logError: number };

export interface PkFit {
  compartments: number;
  halfLife: number;
  geometricError: number;
  concentration(time: number): number;
  bioavailability?: number;
}

const positive = (samples: readonly Sample[]) =>
  samples.filter(([time, value]) => time >= 0 && value > 0);
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function exponential(samples: readonly Sample[]): Disposition | null {
  const x = samples.map(([time]) => time);
  const y = samples.map(([, value]) => Math.log(value));
  const centerX = mean(x);
  const centerY = mean(y);
  const covariance = x.reduce(
    (sum, time, index) => sum + (time - centerX) * (y[index] - centerY),
    0,
  );
  const variance = x.reduce((sum, time) => sum + (time - centerX) ** 2, 0);
  const rate = -covariance / variance;
  const intercept = centerY + rate * centerX;
  const amplitude = Math.exp(intercept);
  if (!(rate > 0 && amplitude > 0 && Number.isFinite(amplitude))) return null;
  const logError = mean(
    x.map((time, index) => (y[index] - (intercept - rate * time)) ** 2),
  );
  return { components: [{ rate, amplitude }], logError };
}

function rateLimits(samples: readonly Sample[]): [number, number] {
  const times = samples.map(([time]) => time).sort((a, b) => a - b);
  const firstGap = Math.min(
    ...times
      .map((time, i) => time - (times[i - 1] ?? 0))
      .filter((value) => value > 0),
  );
  return [0.005 / (times.at(-1) ?? 1), 12 / firstGap];
}

function grid(minimum: number, maximum: number, divisions: number) {
  const start = Math.log(minimum);
  const step = (Math.log(maximum) - start) / divisions;
  return Array.from(
    { length: divisions + 1 },
    (_, index) => start + index * step,
  );
}

function logSum(a: number, b: number) {
  const larger = Math.max(a, b);
  return larger + Math.log1p(Math.exp(-Math.abs(a - b)));
}

function correctedAic(error: number, points: number, parameters: number) {
  return (
    points * Math.log(Math.max(error, 1e-12)) +
    2 * parameters +
    (2 * parameters * (parameters + 1)) / (points - parameters - 1)
  );
}

function fitDistribution(samples: readonly Sample[]): Disposition | null {
  if (samples.length < 3) return null;
  const single = exponential(samples);
  if (!single || samples.length < 7) return single;

  const y = samples.map(([, value]) => Math.log(value));
  const rates = grid(...rateLimits(samples), 18);
  const rateStep = rates[1] - rates[0];
  // Seed the slow phase with the measured terminal slope. A wide log grid
  // alone can miss the narrow basin identified by late samples.
  const terminal = exponential(samples.slice(-3));
  const slowRates = terminal
    ? [...rates, Math.log(terminal.components[0].rate)]
    : rates;
  let best = { error: Infinity, fast: 0, slow: 0, mix: 0, scale: 0 };
  function evaluate(fast: number, slow: number, mix: number) {
    const alpha = Math.exp(fast);
    const beta = Math.exp(slow);
    if (alpha <= 1.1 * beta) return;
    const fraction = 1 / (1 + Math.exp(-mix));
    const shape = samples.map(([time]) =>
      logSum(
        Math.log(fraction) - alpha * time,
        Math.log1p(-fraction) - beta * time,
      ),
    );
    const scale = mean(y.map((value, index) => value - shape[index]));
    if (!Number.isFinite(Math.exp(scale))) return;
    const error = mean(
      y.map((value, index) => (value - shape[index] - scale) ** 2),
    );
    if (error < best.error) best = { error, fast, slow, mix, scale };
  }
  for (const fast of rates) {
    for (const slow of slowRates) {
      for (const mix of [-2.5, -1, 0, 1, 2.5]) evaluate(fast, slow, mix);
    }
  }
  for (let step = rateStep; step >= 0.0005; step /= 2) {
    const origin = best;
    for (const fast of [-1, 0, 1]) {
      for (const slow of [-1, 0, 1]) {
        for (const mix of [-1, 0, 1]) {
          const candidate = origin.mix + mix * step;
          if (Math.abs(candidate) <= 5) {
            evaluate(
              origin.fast + fast * step,
              origin.slow + slow * step,
              candidate,
            );
          }
        }
      }
    }
  }
  // Include the shared residual-variance parameter when comparing models.
  if (
    correctedAic(best.error, samples.length, 5) >=
    correctedAic(single.logError, samples.length, 3)
  )
    return single;

  const fraction = 1 / (1 + Math.exp(-best.mix));
  const total = Math.exp(best.scale);
  return {
    components: [
      { rate: Math.exp(best.fast), amplitude: total * fraction },
      { rate: Math.exp(best.slow), amplitude: total * (1 - fraction) },
    ],
    logError: best.error,
  };
}

// Convolution with a first-order absorption depot; expm1 keeps nearby rates stable.
function absorbed(time: number, absorption: number, elimination: number) {
  const separation = Math.abs(absorption - elimination);
  const integral =
    separation === 0 ? time : -Math.expm1(-separation * time) / separation;
  return (
    Math.exp(-Math.min(absorption, elimination) * time) * absorption * integral
  );
}

function fitAbsorption(
  samples: readonly Sample[],
  disposition: Disposition,
): PkFit | null {
  const peak = samples.reduce(
    (best, point, index) => (point[1] > samples[best][1] ? index : best),
    0,
  );
  if (samples.length < 4 || peak === 0 || peak === samples.length - 1)
    return null;
  const { components } = disposition;
  // Same compound and linear disposition: normalize the unit-IV response by the route doses.
  const doseRatio = pkRoutes[1].dose / pkRoutes[0].dose;
  const response = (time: number, absorption: number) =>
    components.reduce(
      (sum, { rate, amplitude }) =>
        sum + amplitude * absorbed(time, absorption, rate),
      0,
    ) * doseRatio;
  const y = samples.map(([, value]) => Math.log(value));
  const rates = grid(...rateLimits(samples), 48);
  let best = { error: Infinity, rate: 0, fraction: 0 };
  function evaluate(logRate: number) {
    const rate = Math.exp(logRate);
    const offsets = samples.map(
      ([time], index) => y[index] - Math.log(response(time, rate)),
    );
    if (!offsets.every(Number.isFinite)) return;
    const logFraction = Math.min(0, mean(offsets));
    const error = mean(offsets.map((value) => (value - logFraction) ** 2));
    if (error < best.error)
      best = { error, rate, fraction: Math.exp(logFraction) };
  }
  rates.forEach(evaluate);
  if (!best.rate) return null;
  for (let step = rates[1] - rates[0]; step >= 0.0001; step /= 2) {
    const center = Math.log(best.rate);
    evaluate(center - step);
    evaluate(center + step);
  }
  const { rate, fraction, error } = best;
  return {
    compartments: components.length,
    halfLife:
      Math.LN2 /
      Math.min(rate, ...components.map((component) => component.rate)),
    geometricError: Math.exp(Math.sqrt(error)),
    concentration: (time) => response(time, rate) * fraction,
    bioavailability: fraction,
  };
}

export function fitMousePk(
  curves: { IV?: readonly Sample[]; PO?: readonly Sample[] } | undefined,
) {
  const iv = fitDistribution(positive(curves?.IV ?? []));
  if (!iv) return {};
  const { components, logError } = iv;
  const IV: PkFit = {
    compartments: components.length,
    halfLife: Math.LN2 / Math.min(...components.map(({ rate }) => rate)),
    geometricError: Math.exp(Math.sqrt(logError)),
    concentration: (time) =>
      components.reduce(
        (sum, { rate, amplitude }) => sum + amplitude * Math.exp(-rate * time),
        0,
      ),
  };
  const oralSamples = positive(curves?.PO ?? []).filter(([time]) => time > 0);
  const PO = fitAbsorption(oralSamples, iv);
  return { IV, PO: PO ?? undefined };
}
