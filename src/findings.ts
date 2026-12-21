import type { Rule, Settings } from "./config.ts";

export interface Finding {
  path: string;
  line: number;
  column: number;
  rule: Rule;
  message: string;
  severity: "warn" | "error";
}

export interface Measurement extends Finding {
  key: string;
  amount: number;
}

export interface Location {
  line: number;
  column: number;
}

export class Report {
  readonly entries: Measurement[] = [];

  readonly path: string;
  readonly settings: Settings;

  constructor(path: string, settings: Settings) {
    this.path = path;
    this.settings = settings;
  }

  add(rule: Rule, at: Location, message: string, scope = "", amount = 1) {
    const severity = this.settings.levels[rule];
    if (severity !== "off") {
      this.entries.push({
        path: this.path,
        line: at.line,
        column: at.column + 1,
        rule,
        message,
        severity,
        key: JSON.stringify([rule, scope]),
        amount,
      });
    }
  }
}

export function publicFinding({
  path,
  line,
  column,
  rule,
  severity,
  message,
}: Measurement): Finding {
  return { path, line, column, rule, severity, message };
}
