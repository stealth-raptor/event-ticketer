import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { Field, FormError } from '../components/Field.js';
import { heading, primaryButton } from '../components/styles.js';
import { api } from '../lib/api.js';
import { formErrors } from '../lib/formErrors.js';
import { setSession, useSession } from '../lib/session.js';
import type { Session } from '../lib/types.js';

const fields = ['name', 'email', 'password'] as const;

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const session = useSession();
  const submit = useMutation({
    mutationFn: (body: object) => api<Session>(`/auth/${mode}`, 'POST', body),
    onSuccess: setSession,
  });
  const errors = formErrors(submit.error, fields);

  if (session) return <Navigate to="/" replace />;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submit.isPending) return;
    submit.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <section className="mx-auto max-w-md rounded-xl bg-paper p-6 text-ink sm:p-8">
      <h1 className={heading}>{registering ? 'Create account' : 'Log in'}</h1>
      <p className="mb-6 border-b-2 border-dashed border-ink/30 pb-4">
        {registering ? 'Your seat is waiting.' : 'Welcome back to the box office.'}
      </p>
      {/* The server validates, so its messages are the ones shown. */}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError message={errors.form} />
        {registering && (
          <Field label="Name" name="name" autoComplete="name" error={errors.fields.name} />
        )}
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          error={errors.fields.email}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={registering ? 'new-password' : 'current-password'}
          error={errors.fields.password}
        />
        <button type="submit" className={primaryButton} disabled={submit.isPending}>
          {submit.isPending ? 'Please wait…' : registering ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        {registering ? 'Already have an account? ' : 'New here? '}
        <Link to={registering ? '/login' : '/register'} className="font-semibold underline">
          {registering ? 'Log in' : 'Create one'}
        </Link>
      </p>
    </section>
  );
}
