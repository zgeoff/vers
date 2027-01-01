// mulberry32, which spreads consecutive seeds well. A roll of 6 gives 0 to 5.
export function buildRoll(seed: number) {
  let state = seed >>> 0;

  return (size: number) => {
    state = (state + 1_831_565_813) >>> 0;

    let mixed = Math.imul(state ^ (state >>> 15), state | 1);

    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

    return ((mixed ^ (mixed >>> 14)) >>> 0) % size;
  };
}
