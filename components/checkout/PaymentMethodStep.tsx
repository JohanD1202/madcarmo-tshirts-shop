export default function PaymentMethodStep() {
  return (
    <div className="text-center py-6">
      <p className="text-sm text-gray-500">Las opciones de pago estarán disponibles próximamente.</p>

      <button
        type="button"
        disabled
        className="mt-6 w-full bg-black text-white py-4 rounded-full text-sm font-medium tracking-wide opacity-40 cursor-not-allowed"
      >
        Finalizar compra
      </button>
    </div>
  )
}
