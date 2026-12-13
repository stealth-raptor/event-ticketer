/** Postgres text cannot hold the NUL character. */
export const isStorableText = (value: string) => !value.includes('\u0000');

export const unstorableText = 'contains a character that is not allowed';
