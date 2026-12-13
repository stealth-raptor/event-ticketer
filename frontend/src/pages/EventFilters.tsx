import type { FormEvent } from 'react';
import { Field, FormError, SelectField } from '../components/Field.js';
import { primaryButton, quietButton } from '../components/styles.js';
import { endOfDayIso, startOfDayIso } from '../lib/dates.js';
import type { FormErrors } from '../lib/formErrors.js';
import { categories } from '../lib/types.js';

export const filterFields = [
  'name',
  'venue',
  'category',
  'from',
  'to',
  'minPrice',
  'maxPrice',
] as const;

export type FilterField = (typeof filterFields)[number];

/** Turns the form into a query string, leaving out empty filters. */
function toQuery(form: FormData): string {
  const text = (name: FilterField) => String(form.get(name) ?? '').trim();
  const values: Record<FilterField, string | undefined> = {
    name: text('name'),
    venue: text('venue'),
    category: text('category'),
    from: startOfDayIso(text('from')),
    to: endOfDayIso(text('to')),
    minPrice: text('minPrice'),
    maxPrice: text('maxPrice'),
  };
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value) query.set(name, value);
  return query.toString();
}

export function EventFilters({
  errors,
  onSearch,
}: {
  errors: FormErrors<FilterField>;
  onSearch: (query: string) => void;
}) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(toQuery(new FormData(event.currentTarget)));
  }

  return (
    <form
      role="search"
      aria-label="Events"
      noValidate
      onSubmit={onSubmit}
      onReset={() => onSearch('')}
      className="mb-8 grid gap-4 rounded-xl bg-ink-soft p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <Field label="Name" name="name" error={errors.fields.name} />
      <Field label="Venue" name="venue" error={errors.fields.venue} />
      <SelectField label="Category" name="category" error={errors.fields.category}>
        <option value="">Any</option>
        {categories.map((category) => (
          <option key={category} value={category}>
            {category.charAt(0).toUpperCase() + category.slice(1)}
          </option>
        ))}
      </SelectField>
      <Field label="From" name="from" type="date" error={errors.fields.from} />
      <Field label="To" name="to" type="date" error={errors.fields.to} />
      <Field
        label="Min price (₹)"
        name="minPrice"
        type="number"
        min="0"
        inputMode="decimal"
        error={errors.fields.minPrice}
      />
      <Field
        label="Max price (₹)"
        name="maxPrice"
        type="number"
        min="0"
        inputMode="decimal"
        error={errors.fields.maxPrice}
      />
      <div className="flex items-end gap-3">
        <button type="submit" className={`${primaryButton} flex-1`}>
          Search
        </button>
        <button type="reset" className={quietButton}>
          Clear
        </button>
      </div>
      <div className="col-span-full empty:hidden">
        <FormError message={errors.form} />
      </div>
    </form>
  );
}
