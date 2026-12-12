import { createSocialImage, socialImageSize } from '@/lib/metadata/social-image'

export const alt = 'Shipyard: Intelligence, put to work'
export const size = socialImageSize
export const contentType = 'image/png'
export default function OpenGraphImage() {
  return createSocialImage()
}
