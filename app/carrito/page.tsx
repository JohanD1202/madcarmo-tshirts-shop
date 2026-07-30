'use client'

import { useMemo, useState } from 'react'
import { useCart } from '@/contexts/CartContext'
import { useCheckoutBuyerInfo } from '@/hooks/useCheckoutBuyerInfo'
import { computeCheckoutSummary } from '@/lib/checkout/checkout_utils'
import { syncBuyerInfoToProfile } from '@/lib/checkout/checkout_profile_sync'
import type { CheckoutDeliveryMethod, CheckoutStepStatus } from '@/types/checkout'
import EmptyCart from '@/components/cart/EmptyCart'
import Accordion from '@/components/ui/Accordion'
import CheckoutStepCard from '@/components/checkout/CheckoutStepCard'
import CheckoutSummaryStep from '@/components/checkout/CheckoutSummaryStep'
import BuyerInfoForm from '@/components/checkout/BuyerInfoForm'
import DeliveryMethodStep from '@/components/checkout/DeliveryMethodStep'
import PaymentMethodStep from '@/components/checkout/PaymentMethodStep'
import OrderSummarySidebar from '@/components/checkout/OrderSummarySidebar'

export default function CarritoPage() {
  const { items, isHydrated, setQuantity, removeItem } = useCart()
  const buyerInfo = useCheckoutBuyerInfo()
  const [deliveryMethod, setDeliveryMethod] = useState<CheckoutDeliveryMethod | null>(null)

  const summary = useMemo(() => computeCheckoutSummary(items), [items])

  if (isHydrated && items.length === 0) {
    return <EmptyCart />
  }

  function handleContinueBuyerInfo() {
    buyerInfo.markSubmitted()
    if (buyerInfo.isValid) {
      void syncBuyerInfoToProfile(buyerInfo.data.customer)
    }
  }

  const deliveryConfirmed = deliveryMethod !== null && buyerInfo.isShippingValid

  const summaryStatus: CheckoutStepStatus = 'complete'
  const buyerStepStatus: CheckoutStepStatus = buyerInfo.isValid ? 'complete' : 'active'
  const deliveryStepStatus: CheckoutStepStatus = !buyerInfo.isValid ? 'locked' : deliveryConfirmed ? 'complete' : 'active'
  const paymentStepStatus: CheckoutStepStatus = !deliveryConfirmed ? 'locked' : 'active'

  return (
    <div className="max-w-6xl mx-auto px-6 py-16">
      <h1 className="text-3xl font-semibold mb-10">Checkout</h1>

      <div className="md:hidden mb-8">
        <Accordion title={`Ver resumen del pedido · $${summary.total.toLocaleString('es-CO')}`}>
          <OrderSummarySidebar items={items} summary={summary} />
        </Accordion>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
        <div className="md:col-span-2 flex flex-col gap-6">
          <CheckoutStepCard step={1} title="Resumen de compra" status={summaryStatus}>
            <CheckoutSummaryStep
              items={items}
              summary={summary}
              onChangeQuantity={setQuantity}
              onRemove={removeItem}
            />
          </CheckoutStepCard>

          <CheckoutStepCard step={2} title="Información del comprador" status={buyerStepStatus}>
            <BuyerInfoForm
              data={buyerInfo.data}
              errors={buyerInfo.errors}
              touched={buyerInfo.touched}
              submitted={buyerInfo.submitted}
              setCustomerField={buyerInfo.setCustomerField}
              setDocumentType={buyerInfo.setDocumentType}
              setAgeConfirmed={buyerInfo.setAgeConfirmed}
              setHabeasDataAccepted={buyerInfo.setHabeasDataAccepted}
              handleBlur={buyerInfo.handleBlur}
              onContinue={handleContinueBuyerInfo}
            />
          </CheckoutStepCard>

          <CheckoutStepCard
            step={3}
            title="Método de entrega"
            status={deliveryStepStatus}
            lockedMessage="Completa tus datos de comprador para continuar."
          >
            <DeliveryMethodStep
              value={deliveryMethod}
              onChange={setDeliveryMethod}
              address={buyerInfo.data.shippingAddress}
              setAddressField={buyerInfo.setAddressField}
              recipient={buyerInfo.data.recipient}
              setRecipientName={buyerInfo.setRecipientName}
              notes={buyerInfo.data.notes}
              setNotes={buyerInfo.setNotes}
              errors={buyerInfo.shippingErrors}
              touched={buyerInfo.touched}
              submitted={buyerInfo.shippingSubmitted}
              handleBlur={buyerInfo.handleBlur}
              onContinue={buyerInfo.markShippingSubmitted}
            />
          </CheckoutStepCard>

          <CheckoutStepCard
            step={4}
            title="Método de pago"
            status={paymentStepStatus}
            lockedMessage="Completa el método de entrega para continuar."
          >
            <PaymentMethodStep />
          </CheckoutStepCard>
        </div>

        <div className="hidden md:block md:col-span-1">
          <div className="bg-gray-50 rounded-2xl p-6 sticky top-6">
            <OrderSummarySidebar items={items} summary={summary} />
          </div>
        </div>
      </div>
    </div>
  )
}
