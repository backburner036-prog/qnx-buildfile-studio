import type { BuildfileDocument } from '../parser';
import { RULES, validateDocument } from './rules';
import type { Diagnostic, ValidateOptions } from './types';

export { RULES, validateDocument };
export type { Diagnostic, DiagnosticSeverity, ValidateOptions } from './types';

/** Validate a parsed buildfile document with all rules. */
export function validate(
  doc: BuildfileDocument,
  options: ValidateOptions = {},
): Diagnostic[] {
  return validateDocument(doc, options);
}
