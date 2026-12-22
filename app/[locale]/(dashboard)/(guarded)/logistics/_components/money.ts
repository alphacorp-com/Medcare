export const money = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
export const today = () => new Date().toISOString().slice(0, 10);
