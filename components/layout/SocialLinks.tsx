import WhatsAppIcon from '@/components/icons/WhatsAppIcon'
import FacebookIcon from '@/components/icons/FacebookIcon'
import TikTokIcon from '@/components/icons/TikTokIcon'
import { getWhatsAppLink } from '@/lib/utils/whatsapp'

// Facebook y TikTok todavía no tienen cuenta real de Madcarmo: URLs
// placeholder, listas para reemplazar por las definitivas cuando existan
// (ver requisito "pueden quedar preparados con URLs placeholder").
const FACEBOOK_URL = 'https://www.facebook.com/madcarmo'
const TIKTOK_URL = 'https://www.tiktok.com/@madcarmo'

const SOCIAL_LINKS = [
  { label: 'WhatsApp', href: getWhatsAppLink(), Icon: WhatsAppIcon },
  { label: 'Facebook', href: FACEBOOK_URL, Icon: FacebookIcon },
  { label: 'TikTok', href: TIKTOK_URL, Icon: TikTokIcon },
]

export default function SocialLinks() {
  return (
    <div className="flex items-center justify-center gap-4">
      {SOCIAL_LINKS.map(({ label, href, Icon }) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white transition hover:bg-white hover:text-black"
        >
          <Icon size={20} />
        </a>
      ))}
    </div>
  )
}
