import { PAY } from "../config/economy";

// The money of one run: kills and hordes survived. It is paid once, at the end of the run.
// Pure, so it is unit tested. Numbers are in config/economy.ts.

export type Earnings = {
  kill: (xp: number) => void; // the XP the enemy was worth
  total: (hordes: number) => number; // $ so far. hordes: survived, not counting the one going on
  payOut: (hordes: number) => number; // the total the first time, 0 from then on
  reset: () => void;
};

// pay: how many times the money of a kill on this map (config/enemies.ts Foes)
export function createEarnings(pay = 1): Earnings {
  let kills = 0; // $
  let paid = false;
  const total = (hordes: number) => kills + hordes * PAY.horde;
  return {
    kill(xp) {
      kills += xp * PAY.perXp * pay;
    },
    total,
    payOut(hordes) {
      if (paid) return 0;
      paid = true;
      return total(hordes);
    },
    reset() {
      kills = 0;
      paid = false;
    },
  };
}

export const dollars = (amount: number) => `$${amount.toLocaleString("en-US")}`;
