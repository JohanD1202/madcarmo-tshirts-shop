// Prueba mínima de que el Home puede reflejar la campaña activa (ver
// getActiveCampaign en lib/services/campaigns_service.ts). Intencionalmente
// simple: sin banners, colores ni countdowns — eso queda para una etapa
// posterior de theming visual del Home.
export default function CampaignBanner({ message }: { message: string }) {
  return (
    <div className="w-full bg-black text-white text-center text-sm tracking-wide py-2 px-4">
      {message}
    </div>
  )
}
