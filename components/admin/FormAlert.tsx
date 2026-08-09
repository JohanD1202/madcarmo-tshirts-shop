type FormAlertProps = {
  error?: string
  success?: string
}

export default function FormAlert({ error, success }: FormAlertProps) {
  if (!error && !success) return null

  return (
    <p
      className={`text-sm p-3 rounded-lg mb-4 ${
        error ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40' : 'text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40'
      }`}
    >
      {error ?? success}
    </p>
  )
}
