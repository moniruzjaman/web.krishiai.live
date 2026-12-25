import { afterEach, describe, expect, it, vi } from "vitest";
import { getTursoConfig } from "./turso";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getTursoConfig", () => {
  it("prefers the canonical Turso environment-variable pair", () => {
    vi.stubEnv("TURSO_DATABASE_URL", "libsql://canonical.turso.io");
    vi.stubEnv("TURSO_AUTH_TOKEN", "canonical-token");
    vi.stubEnv("TURSO_URL", "libsql://legacy.turso.io");
    vi.stubEnv("WEB_AGRI_WISDOM_TURSO_DATABASE_URL", "libsql://prefixed.turso.io");
    vi.stubEnv("WEB_AGRI_WISDOM_TURSO_AUTH_TOKEN", "prefixed-token");

    expect(getTursoConfig()).toEqual({
      url: "libsql://canonical.turso.io",
      authToken: "canonical-token",
    });
  });

  it("supports the existing TURSO_URL and TURSO_AUTH_TOKEN pair", () => {
    vi.stubEnv("TURSO_URL", "libsql://legacy.turso.io");
    vi.stubEnv("TURSO_AUTH_TOKEN", "legacy-token");

    expect(getTursoConfig()).toEqual({
      url: "libsql://legacy.turso.io",
      authToken: "legacy-token",
    });
  });

  it("supports the existing Agri Wisdom-prefixed pair", () => {
    vi.stubEnv("WEB_AGRI_WISDOM_TURSO_DATABASE_URL", "libsql://prefixed.turso.io");
    vi.stubEnv("WEB_AGRI_WISDOM_TURSO_AUTH_TOKEN", "prefixed-token");

    expect(getTursoConfig()).toEqual({
      url: "libsql://prefixed.turso.io",
      authToken: "prefixed-token",
    });
  });

  it("returns null when no complete URL/token pair is configured", () => {
    vi.stubEnv("TURSO_URL", "libsql://legacy.turso.io");
    vi.stubEnv("WEB_AGRI_WISDOM_TURSO_AUTH_TOKEN", "prefixed-token");

    expect(getTursoConfig()).toBeNull();
  });
});
