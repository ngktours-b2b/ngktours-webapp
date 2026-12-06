export type UpstashEnvStatus = {
  configured: boolean;
  restUrlConfigured: boolean;
  restTokenConfigured: boolean;
  /** Hostname only — never the full URL with credentials. */
  restUrlHost: string | null;
};

export type UpstashConnectionTestResult = {
  ok: boolean;
  testedAt: string;
  message: string;
  pingOk: boolean;
  readWriteOk: boolean;
  latencyMs: number | null;
};
