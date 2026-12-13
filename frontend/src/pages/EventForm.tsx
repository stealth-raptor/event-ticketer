import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Field, FormError, SelectField } from '../components/Field.js';
import { primaryButton } from '../components/styles.js';
import { api } from '../lib/api.js';
import { isoToLocal, localToIso } from '../lib/dates.js';
import { formErrors } from '../lib/formErrors.js';
import { categories, type TicketedEvent } from '../lib/types.js';

const fields = [
  'eventCode',
  'name',
  'venue',
  'category',
  'startsAt',
  'price',
  'seatsAvailable',
] as const;

/** Reads the form as the API expects it. Blank numbers are left out, not zero. */
function toBody(form: FormData, editing: boolean) {
  const text = (name: (typeof fields)[number]) => String(form.get(name) ?? '');
  const number = (name: 'price' | 'seatsAvailable') =>
    text(name) === '' ? undefined : Number(text(name));

  return {
    eventCode: text('eventCode'),
    name: text('name'),
    venue: text('venue'),
    category: text('category'),
    startsAt: localToIso(text('startsAt')),
    price: number('price'),
    // Seats of an existing event change only through bookings and add-seats.
    ...(editing ? {} : { seatsAvailable: number('seatsAvailable') }),
  };
}

/** Adds an event, or replaces `event` when one is given. */
export function EventForm({ event, onSaved }: { event?: TicketedEvent; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: object) =>
      event ? api(`/events/${event.id}`, 'PUT', body) : api('/events', 'POST', body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      onSaved();
    },
  });
  const errors = formErrors(save.error, fields);

  function onSubmit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    if (!save.isPending) save.mutate(toBody(new FormData(submitted.currentTarget), !!event));
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
      <FormError message={errors.form} />
      <Field
        label="Event code"
        name="eventCode"
        defaultValue={event?.eventCode}
        error={errors.fields.eventCode}
      />
      <Field label="Name" name="name" defaultValue={event?.name} error={errors.fields.name} />
      <Field label="Venue" name="venue" defaultValue={event?.venue} error={errors.fields.venue} />
      <SelectField
        label="Category"
        name="category"
        defaultValue={event?.category ?? categories[0]}
        error={errors.fields.category}
      >
        {categories.map((category) => (
          <option key={category} value={category}>
            {category.charAt(0).toUpperCase() + category.slice(1)}
          </option>
        ))}
      </SelectField>
      <Field
        label="Starts at"
        name="startsAt"
        type="datetime-local"
        defaultValue={event ? isoToLocal(event.startsAt) : ''}
        error={errors.fields.startsAt}
      />
      <Field
        label="Price (₹)"
        name="price"
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        defaultValue={event?.price}
        error={errors.fields.price}
      />
      {!event && (
        <Field
          label="Seats available"
          name="seatsAvailable"
          type="number"
          min="1"
          inputMode="numeric"
          error={errors.fields.seatsAvailable}
        />
      )}
      <button type="submit" className={primaryButton} disabled={save.isPending}>
        {save.isPending ? 'Saving…' : event ? 'Save changes' : 'Add event'}
      </button>
    </form>
  );
}
