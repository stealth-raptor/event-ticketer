import { ApiError } from './api.js';

export interface FormErrors<Field extends string> {
  fields: Partial<Record<Field, string>>;
  form?: string | undefined;
}

// Conflicts that belong to one input.
const fieldByCode: Record<string, string> = {
  EMAIL_TAKEN: 'email',
  EVENT_CODE_TAKEN: 'eventCode',
  INSUFFICIENT_SEATS: 'tickets',
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Splits a server error between the inputs of a form. Validation messages look
 * like "email must be valid; password is too short".
 */
export function formErrors<Field extends string>(
  error: unknown,
  fields: readonly Field[],
): FormErrors<Field> {
  const result: FormErrors<Field> = { fields: {} };
  if (!error) return result;
  if (!(error instanceof ApiError)) return { ...result, form: 'Something went wrong.' };

  const isField = (name: string): name is Field => (fields as readonly string[]).includes(name);
  const byCode = fieldByCode[error.code];
  if (byCode && isField(byCode)) {
    result.fields[byCode] = error.message;
    return result;
  }
  if (error.code !== 'VALIDATION_ERROR') return { ...result, form: error.message };

  const unplaced: string[] = [];
  for (const part of error.message.split('; ')) {
    const [name = '', ...rest] = part.split(' ');
    if (isField(name)) result.fields[name] ??= capitalise(rest.join(' '));
    else unplaced.push(part);
  }
  if (unplaced.length) result.form = unplaced.join('; ');
  return result;
}
