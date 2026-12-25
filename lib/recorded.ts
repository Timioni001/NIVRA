import run from "./recorded-run.json";

/** One real execution, saved from the API by demo/record.ts. The landing page shows it and says when and where it ran. */
export interface Recorded {
  date: string; where: string; name: string; source: string;
  prepare: { machine_ms: number; setup_ms: number; capture_ms: number };
  branches: { label: string; name: string; outcome: string; fork_ms: number; run_ms: number; summary: string; tests: { passed: number; total: number }; focus: { name: string; before: number; after: number; unit: string } }[];
}
export const recorded: Recorded = run;
export const recordedOn = new Date(recorded.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
