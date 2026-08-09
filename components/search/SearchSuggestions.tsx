'use client'

type SearchSuggestionsProps = {
  suggestions: string[]
  activeSuggestion: string
  loading: boolean
  onHover: (suggestion: string) => void
  onSelect: (suggestion: string) => void
}

export default function SearchSuggestions({
  suggestions,
  activeSuggestion,
  loading,
  onHover,
  onSelect,
}: SearchSuggestionsProps) {
  return (
    <div className="flex flex-col">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 px-4 pt-4 pb-2">
        Sugerencias
      </h3>

      {suggestions.length === 0 && !loading && (
        <p className="px-4 pb-4 text-sm text-gray-400 dark:text-gray-500">Sin sugerencias</p>
      )}

      <ul className="flex flex-col pb-2 overflow-y-auto">
        {suggestions.map((suggestion) => (
          <li key={suggestion}>
            <button
              type="button"
              onMouseEnter={() => onHover(suggestion)}
              onFocus={() => onHover(suggestion)}
              onClick={() => onSelect(suggestion)}
              className={`
                w-full text-left px-4 py-2.5 text-sm transition-colors truncate
                ${suggestion.toLowerCase() === activeSuggestion.toLowerCase()
                  ? 'bg-gray-100 text-black font-medium dark:bg-gray-800 dark:text-gray-100'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-black dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'}
              `}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
