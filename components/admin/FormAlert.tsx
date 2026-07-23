type FormAlertProps = {
  error?: string
  success?: string
}

export default function FormAlert({ error, success }: FormAlertProps) {
  if (!error && !success) return null

  return (
    <p
      className={`text-sm p-3 rounded-lg mb-4 ${
        error ? 'text-red-600 bg-red-50' : 'text-green-700 bg-green-50'
      }`}
    >
      {error ?? success}
    </p>
  )
}
