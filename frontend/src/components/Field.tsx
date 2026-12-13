import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

const control =
  'min-h-11 w-full min-w-0 rounded-md border-2 border-current/30 bg-transparent px-3 aria-invalid:border-accent';

interface Common {
  label: string;
  error?: string | undefined;
  hint?: string;
}

function Wrapper({
  label,
  error,
  hint,
  children,
}: Common & {
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold uppercase tracking-wide">
        {label}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': note ? noteId : undefined })}
      {note && (
        <p id={noteId} className={error ? 'text-sm font-semibold underline' : 'text-sm opacity-75'}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Field({ label, error, hint, ...input }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Wrapper label={label} error={error} {...(hint ? { hint } : {})}>
      {(props) => <input className={control} {...input} {...props} />}
    </Wrapper>
  );
}

export function SelectField({
  label,
  error,
  children,
  ...select
}: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Wrapper label={label} error={error}>
      {(props) => (
        <select className={`${control} [&>option]:text-ink`} {...select} {...props}>
          {children}
        </select>
      )}
    </Wrapper>
  );
}

/** A problem with the form as a whole. */
export function FormError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border-l-4 border-accent bg-accent/15 p-3 font-semibold">
      {message}
    </p>
  );
}
