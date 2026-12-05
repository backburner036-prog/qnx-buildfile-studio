import type { BuildfileDocument } from '../parser';
import { RULES, validateDocument } from './rules';
import type { Diagnostic, ValidateOptions } from './types';

export { RULES, validateDocument };
export type { Diagnostic, DiagnosticSeverity, ValidateOptions } from './types';
export {
  FIXABLE_RULE_IDS,
  applyAllFixes,
  applyFix,
  isFixable,
} from './autofix';
export type { ApplyAllResult } from './autofix';
export { elfMachineName } from './rules';

/** Validate a parsed buildfile document with all rules. */
export function validate(
  doc: BuildfileDocument,
  options: ValidateOptions = {},
): Diagnostic[] {
  return validateDocument(doc, options);
}
