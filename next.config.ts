import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lbzqtfkpocsvsqmufgxx.supabase.co',
      },
    ],
    // 90 se usa en las imágenes de producto (tarjeta y ficha) para que se
    // vean nítidas incluso cuando `sizes` ya limita el ancho pedido al
    // tamaño real en pantalla (ver ProductCard.tsx / ProductGallery.tsx).
    qualities: [75, 90],
  },
};

export default nextConfig;