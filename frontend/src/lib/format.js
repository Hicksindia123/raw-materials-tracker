/** Quantities in Indian grouping (1,23,456), up to 3 decimals. */
export const formatQty = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 })
