// A known failure of the "Data and trends" module: the code is translated by the screen.
export type AnalyticsErrorCode =
  | "invalid_dataset"
  | "invalid_level"
  | "invalid_period"
  | "period_too_long"
  | "period_in_future"
  | "invalid_months"
  | "export_too_large"
  | "too_many_exports"
  | "pseudonym_key_unreadable";

export class AnalyticsError extends Error {
  constructor(
    public readonly code: AnalyticsErrorCode,
    public readonly status: number
  ) {
    super(code);
    this.name = "AnalyticsError";
  }
}
