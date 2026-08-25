import WhatsAppIcon from '@/components/icons/WhatsAppIcon'
import InstagramIcon from '@/components/icons/InstagramIcon'
import { getWhatsAppLink } from '@/lib/utils/whatsapp'

const INSTAGRAM_URL = 'https://www.instagram.com/madcarmo_col?igsi=eGpwdWs3bHg3N2c1'

const SOCIAL_LINKS = [
  { label: 'WhatsApp', href: getWhatsAppLink(), Icon: WhatsAppIcon },
  { label: 'Instagram', href: INSTAGRAM_URL, Icon: InstagramIcon },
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
          className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-300 text-black transition hover:bg-black hover:text-white dark:border-white/20 dark:text-white dark:hover:bg-white dark:hover:text-black"
        >
          <Icon size={20} />
        </a>
      ))}
    </div>
  )
}
