/** The mkifs attribute set (QNX SDP 8.0, Utilities Reference).
 *
 * Boolean attributes take a +/- prefix (e.g. `+script`, `-autolink`);
 * value attributes take `name=value` (e.g. `uid=5`, `type=link`).
 * Several tokens must share ONE bracket group: `[uid=5 gid=5]` is correct,
 * `[uid=5] [gid=5]` is not.
 *
 * Source: https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkifs.html
 */

export const BOOLEAN_ATTRIBUTES: ReadonlySet<string> = new Set([
  'autolink',
  'bigendian',
  'compress',
  'followlink',
  'keeplinked',
  'optional',
  'raw',
  'script',
]);

export const VALUE_ATTRIBUTES: ReadonlySet<string> = new Set([
  'cd',
  'chain',
  'code',
  'data',
  'dperms',
  'filter',
  'gid',
  'image',
  'linker',
  'module',
  'perms',
  'physical',
  'prefix',
  'ram',
  'search',
  'type',
  'uid',
  'virtual',
]);

export const KNOWN_ATTRIBUTES: ReadonlySet<string> = new Set([
  ...BOOLEAN_ATTRIBUTES,
  ...VALUE_ATTRIBUTES,
]);

export function attributeKind(name: string): 'boolean' | 'value' | 'unknown' {
  if (BOOLEAN_ATTRIBUTES.has(name)) return 'boolean';
  if (VALUE_ATTRIBUTES.has(name)) return 'value';
  return 'unknown';
}

export function isKnownAttribute(name: string): boolean {
  return KNOWN_ATTRIBUTES.has(name);
}
