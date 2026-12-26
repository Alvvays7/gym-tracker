import { validDate } from './goal.js';

export const bodyAreas = ['neck', 'shoulder', 'elbow', 'wrist', 'chest', 'upper back', 'lower back', 'hip', 'knee', 'ankle', 'foot', 'other'];

export const string = { type: 'string', minLength: 1 };
export const text = maxLength => ({ type: 'string', minLength: 1, maxLength });
export const flag = { type: 'boolean' };
export const date = { type: 'string', format: 'date' };
export const number = (minimum, maximum) => ({ type: 'number', minimum, maximum });
export const integer = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
export const orNull = schema => ({ ...schema, type: [schema.type, 'null'] });
export const choice = values => ({ type: 'string', enum: values });
export const list = (items, minItems = 0, maxItems = 40) => ({ type: 'array', items, minItems, maxItems });
export const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
export const tool = (name, description, inputSchema, destructiveHint = false) => ({
  name, description, inputSchema, annotations: { destructiveHint, openWorldHint: false },
});

export const isRecord = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

// Checks a value against the schemas above. Returns a sentence the coach can act on, or null when it fits.
export function problem(schema, value, path = 'input') {
  const [type, ...others] = [schema.type].flat();
  if (value === null && others.includes('null')) return null;
  if (type === 'object') {
    if (!isRecord(value)) return path + ' must be an object.';
    const missing = (schema.required ?? []).find(key => !Object.hasOwn(value, key));
    if (missing) return path + '.' + missing + ' is missing.';
    for (const [key, entry] of Object.entries(value)) {
      if (!Object.hasOwn(schema.properties, key)) return path + '.' + key + ' isn’t something this tool saves.';
      const found = problem(schema.properties[key], entry, path + '.' + key);
      if (found) return found;
    }
    return null;
  }
  if (type === 'array') {
    if (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems) {
      return path + ' must be a list of ' + schema.minItems + ' to ' + schema.maxItems + ' items.';
    }
    for (const [index, entry] of value.entries()) {
      const found = problem(schema.items, entry, path + '[' + index + ']');
      if (found) return found;
    }
    return null;
  }
  if (type === 'boolean') return typeof value === 'boolean' ? null : path + ' must be true or false.';
  if (type === 'string') {
    if (schema.enum) return schema.enum.includes(value) ? null : path + ' must be one of: ' + schema.enum.join(', ') + '.';
    if (schema.format === 'date') return validDate(value) ? null : path + ' must be a real date like 2027-01-31.';
    return typeof value === 'string' && value.trim() && value.length <= (schema.maxLength ?? Infinity)
      ? null : path + ' must be text' + (schema.maxLength ? ' of up to ' + schema.maxLength + ' characters.' : '.');
  }
  const fits = Number.isFinite(value) && value >= schema.minimum && value <= schema.maximum &&
    (type !== 'integer' || Number.isInteger(value));
  return fits ? null : path + ' must be a ' + (type === 'integer' ? 'whole ' : '') + 'number from ' + schema.minimum + ' to ' + schema.maximum + '.';
}
