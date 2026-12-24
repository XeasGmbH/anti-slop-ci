import { lintDefaults } from "./rules.ts";
import { existsSync, readFileSync } from "node:fs";
import { Minimatch } from "minimatch";

const thresholds = {
  "max-file-lines": 300,
  "max-function-lines": 50,
  "max-component-lines": 80,
  "max-complexity": 12,
  "max-expression-depth": 6,
  "max-regex-length": 64,
};

const defaults = {
  "duplicate-function": "error",
  "similar-function": "warn",
  "max-file-lines": "error",
  "max-function-lines": "error",
  "max-component-lines": "error",
  "max-complexity": "error",
  "max-expression-depth": "error",
  "max-regex-length": "warn",
  "no-explicit-any": "error",
  "no-inline-helper": "warn",
  "no-comments": "off",
  "no-only": "error",
  "no-stale-ui-assertion": "warn",
  ...lintDefaults,
  format: "off",
  "strict-typescript": "warn",
} as const;

export type Rule = keyof typeof defaults;
export type Severity = "error" | "warn" | "off";
export type Settings = {
  levels: Record<Rule, Severity>;
  limits: typeof thresholds;
  ignore: Minimatch[];
};

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected an object for ${name}.`);
  }
  return value as Record<string, unknown>;
}

function override(settings: Settings, key: string, value: unknown) {
  if (!Object.hasOwn(defaults, key)) {
    throw new Error(`Unknown rule: ${key}`);
  }
  if (value === "off" || value === "warn" || value === "error") {
    settings.levels[key as Rule] = value;
    return;
  }
  if (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    Object.hasOwn(thresholds, key)
  ) {
    settings.limits[key as keyof typeof thresholds] = value;
    return;
  }
  throw new Error(`Invalid value for ${key}: ${JSON.stringify(value)}`);
}

function pattern(value: unknown) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Expected non-empty ignore patterns.");
  }
  return new Minimatch(value, { dot: true, nonegate: true, nocomment: true, nobrace: true });
}

function validate(input: unknown) {
  const config = object(input, ".anti-slop.json");
  for (const key of Object.keys(config)) {
    if (!["preset", "ignore", "rules"].includes(key)) {
      throw new Error(`Unknown configuration key: ${key}`);
    }
  }
  return config;
}

export function configure(input: unknown, preset?: string): Settings {
  const config = validate(input);
  const mode = preset ?? config.preset ?? "standard";
  if (mode !== "standard" && mode !== "strict") {
    throw new Error('Expected preset "standard" or "strict".');
  }
  const ignore = config.ignore ?? [];
  if (!Array.isArray(ignore)) {
    throw new Error("Expected an array for ignore.");
  }
  const settings: Settings = {
    levels: { ...defaults },
    limits: { ...thresholds },
    ignore: ignore.map(pattern),
  };
  if (mode === "strict") {
    for (const key of Object.keys(defaults)) {
      settings.levels[key as Rule] = "error";
    }
  }
  settings.levels.format = "off";
  for (const [key, value] of Object.entries(object(config.rules ?? {}, "rules"))) {
    override(settings, key, value);
  }
  return settings;
}

export function readSettings(preset?: string) {
  const file = ".anti-slop.json";
  return configure(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}, preset);
}
