import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Dialog } from '../components/Dialog.js';
import { Field, FormError } from '../components/Field.js';
import { LoadState } from '../components/Status.js';
import { heading, primaryButton, quietButton } from '../components/styles.js';
import { Ticket, ticketGrid } from '../components/Ticket.js';
import { api } from '../lib/api.js';
import { formatPrice } from '../lib/format.js';
import { formErrors } from '../lib/formErrors.js';
import type { TicketedEvent } from '../lib/types.js';
import { EventForm } from './EventForm.js';

function AddSeats({ event }: { event: TicketedEvent }) {
  const [value, setValue] = useState('');
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: () =>
      api(`/events/${event.id}/add-seats`, 'POST', {
        seats: value === '' ? undefined : Number(value),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      setValue('');
    },
  });
  const errors = formErrors(add.error, ['seats']);

  function onSubmit(submitted: FormEvent) {
    submitted.preventDefault();
    if (!add.isPending) add.mutate();
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-2">
      <FormError message={errors.form} />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Field
            label="Seats to add"
            type="number"
            min="1"
            inputMode="numeric"
            value={value}
            onChange={(changed) => setValue(changed.target.value)}
            error={errors.fields.seats}
          />
        </div>
        <button type="submit" className={`${quietButton} mt-6`} disabled={add.isPending}>
          Add seats<span className="sr-only"> to {event.name}</span>
        </button>
      </div>
    </form>
  );
}

function AdminCard({ event, onEdit }: { event: TicketedEvent; onEdit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(`/events/${event.id}`, 'DELETE'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['events'] }),
    onError: () => setConfirming(false),
  });

  return (
    <Ticket
      event={event}
      stub={
        <div className="flex flex-col gap-3">
          <AddSeats event={event} />
          <FormError message={remove.error?.message} />
          {/* The keys stop React turning Delete into "Yes, delete" under the pointer. */}
          {confirming ? (
            <div key="confirm" role="group" aria-label="Confirm deletion" className="flex gap-2">
              <button
                type="button"
                className={`${primaryButton} flex-1`}
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                Yes, delete
              </button>
              <button
                type="button"
                autoFocus
                className={`${quietButton} flex-1`}
                onClick={() => setConfirming(false)}
              >
                Keep it
              </button>
            </div>
          ) : (
            <div key="actions" className="flex gap-2">
              <button type="button" className={`${quietButton} flex-1`} onClick={onEdit}>
                Edit<span className="sr-only"> {event.name}</span>
              </button>
              <button
                type="button"
                className={`${quietButton} flex-1`}
                onClick={() => setConfirming(true)}
              >
                Delete<span className="sr-only"> {event.name}</span>
              </button>
            </div>
          )}
        </div>
      }
    >
      <p className="mt-2 font-semibold">{formatPrice(event.price)}</p>
      <p>
        {event.seatsAvailable.toLocaleString('en-IN')} of{' '}
        {event.totalSeats.toLocaleString('en-IN')} seats left
      </p>
    </Ticket>
  );
}

export function AdminPage() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['events', ''],
    queryFn: () => api<{ events: TicketedEvent[] }>('/events'),
  });
  // null: closed, 'new': adding, otherwise the event being edited.
  const [editing, setEditing] = useState<TicketedEvent | 'new' | null>(null);
  const events = data?.events ?? [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className={heading}>Manage events</h1>
        <button type="button" className={primaryButton} onClick={() => setEditing('new')}>
          New event
        </button>
      </div>
      <LoadState error={error} isPending={isPending} onRetry={() => void refetch()} />
      {data && events.length === 0 && <p>No upcoming events yet.</p>}
      <div className={ticketGrid}>
        {events.map((event) => (
          <AdminCard key={event.id} event={event} onEdit={() => setEditing(event)} />
        ))}
      </div>
      {editing && (
        <Dialog
          title={editing === 'new' ? 'New event' : `Edit ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          <EventForm
            {...(editing === 'new' ? {} : { event: editing })}
            onSaved={() => setEditing(null)}
          />
        </Dialog>
      )}
    </>
  );
}
