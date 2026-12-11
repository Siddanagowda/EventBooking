import type { FormEvent } from 'react'
import type { EventSearchParams } from '../../types/event'

interface EventSearchBarProps {
  filters: EventSearchParams
  onChange: (next: EventSearchParams) => void
  onSearch: () => void
  onClear: () => void
  isLoading: boolean
}

export function EventSearchBar({
  filters,
  onChange,
  onSearch,
  onClear,
  isLoading,
}: EventSearchBarProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSearch()
  }

  const updateField = (key: keyof EventSearchParams, value: string) => {
    onChange({ ...filters, [key]: value })
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Search and filter events"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="search-name" className="block text-xs font-semibold text-slate-700">
            Event name
          </label>
          <input
            id="search-name"
            type="text"
            value={filters.name ?? ''}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="e.g. Jazz, Summit"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="search-venue" className="block text-xs font-semibold text-slate-700">
            Venue
          </label>
          <input
            id="search-venue"
            type="text"
            value={filters.venue ?? ''}
            onChange={(e) => updateField('venue', e.target.value)}
            placeholder="e.g. Grand Theater"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="search-category" className="block text-xs font-semibold text-slate-700">
            Category
          </label>
          <input
            id="search-category"
            type="text"
            value={filters.category ?? ''}
            onChange={(e) => updateField('category', e.target.value)}
            placeholder="e.g. Music, Tech"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="search-min-price" className="block text-xs font-semibold text-slate-700">
              Min price
            </label>
            <input
              id="search-min-price"
              type="number"
              min="0"
              step="0.01"
              value={filters.minPrice ?? ''}
              onChange={(e) => updateField('minPrice', e.target.value)}
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label htmlFor="search-max-price" className="block text-xs font-semibold text-slate-700">
              Max price
            </label>
            <input
              id="search-max-price"
              type="number"
              min="0"
              step="0.01"
              value={filters.maxPrice ?? ''}
              onChange={(e) => updateField('maxPrice', e.target.value)}
              placeholder="500"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="search-start-date" className="block text-xs font-semibold text-slate-700">
            Start date
          </label>
          <input
            id="search-start-date"
            type="date"
            value={filters.startDate ?? ''}
            onChange={(e) => updateField('startDate', e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="search-end-date" className="block text-xs font-semibold text-slate-700">
            End date
          </label>
          <input
            id="search-end-date"
            type="date"
            value={filters.endDate ?? ''}
            onChange={(e) => updateField('endDate', e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex items-end gap-2 sm:col-span-2">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {isLoading ? 'Searching...' : 'Search'}
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={isLoading}
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            Clear filters
          </button>
        </div>
      </div>
    </form>
  )
}
