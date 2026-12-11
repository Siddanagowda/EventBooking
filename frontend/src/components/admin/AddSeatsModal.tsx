import { useState, type FormEvent } from 'react'
import type { EventItem } from '../../types/event'

interface AddSeatsModalProps {
  event: EventItem
  onClose: () => void
  onSubmit: (eventId: number, seats: number) => Promise<void>
  isSubmitting: boolean
  errorMessage: string | null
}

export function AddSeatsModal({
  event,
  onClose,
  onSubmit,
  isSubmitting,
  errorMessage,
}: AddSeatsModalProps) {
  const [seatsInput, setSeatsInput] = useState('10')
  const [validationError, setValidationError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setValidationError(null)
    const parsed = Number(seatsInput)
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setValidationError('Additional seats must be a positive whole number.')
      return
    }
    await onSubmit(event.id, parsed)
  }

  const displayedError = validationError ?? errorMessage

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-seats-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2 id="add-seats-title" className="text-lg font-bold text-slate-900">
          Add seats to {event.name}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Current capacity: {event.available_seats} available / {event.total_seats} total.
        </p>

        {displayedError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {displayedError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="additional-seats" className="block text-xs font-semibold text-slate-700">
              Seats to add
            </label>
            <input
              id="additional-seats"
              type="number"
              min="1"
              step="1"
              value={seatsInput}
              onChange={(e) => setSeatsInput(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Adding...' : 'Confirm add seats'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
