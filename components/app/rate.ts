/** "5.5%": hundredths of a percent, the way a person says them. Nothing when it pays nothing, or we do not know. */
export const rateOf = (bps: number | null) => (bps && bps >= 5 ? `${(bps / 100).toFixed(1).replace(/\.0$/, "")}%` : "");
