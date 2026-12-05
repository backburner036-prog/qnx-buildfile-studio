export type DiagnosticSeverity = 'error' | 'warning';

export interface Diagnostic {
  /** Stable rule id, e.g. "R01". */
  ruleId: string;
  severity: DiagnosticSeverity;
  /** 1-based line number in the source buildfile. */
  line: number;
  /** One-line summary of the problem. */
  message: string;
  /** Why it is a problem (what mkifs does / what breaks). */
  why: string;
  /** How to fix it. */
  fix: string;
}

export interface ValidateOptions {
  /** Optional host-filesystem check. When provided, rule R07 reports files
   *  the resolver cannot find; when omitted, R07 is skipped — a browser
   *  has no host filesystem to check against. The resolver receives the
   *  host path as written (for a plain `path` spec that is the same string;
   *  for `target=host` it is the host side). */
  fileExists?: (hostPath: string) => boolean;
  /** Optional ELF machine check. When provided, rule R28 reports binary
   *  file entries built for a CPU other than x86_64 (e_machine 62); when
   *  omitted, R28 is skipped — a browser has no host filesystem to read.
   *  The resolver receives the host path as written and returns the
   *  `e_machine` value from the ELF header, or null when the file does
   *  not exist or is not an ELF binary. */
  elfMachine?: (hostPath: string) => number | null;
}
